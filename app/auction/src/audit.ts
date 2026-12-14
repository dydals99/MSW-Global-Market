// 정합성 검사. 메소와 아이템이 새거나 복사되지 않았는지 DB 전체를 따진다.
// node src/audit.ts
import { pool } from "./db.ts";

export type AuditResult = { ok: boolean; checks: Record<string, { ok: boolean; detail: unknown }> };

export async function audit(): Promise<AuditResult> {
  const checks: AuditResult["checks"] = {};
  const one = async (sql: string) => (await pool.query(sql)).rows[0];

  // 1. 메소 총량: 지급한 메소 = 유저 잔액 + 수수료 + 판매자가 아직 받지 않은 대금
  const m = await one(`
    SELECT (SELECT coalesce(sum(delta), 0)::bigint FROM meso_ledger WHERE reason = 'grant') AS granted,
           (SELECT coalesce(sum(meso), 0)::bigint FROM players) AS balances,
           (SELECT coalesce(sum(fee), 0)::bigint FROM listings WHERE status = 'sold') AS fees,
           (SELECT coalesce(sum(unit_price * qty - fee), 0)::bigint FROM listings
              WHERE status = 'sold' AND seller_claimed_at IS NULL) AS unclaimed`);
  checks.mesoTotal = { ok: m.granted === m.balances + m.fees + m.unclaimed, detail: m };

  // 2. 유저마다 장부의 합과 잔액이 같다
  const ledger = await pool.query(`
    SELECT p.id, p.meso, coalesce(sum(g.delta), 0)::bigint AS ledger
    FROM players p LEFT JOIN meso_ledger g ON g.player_id = p.id
    GROUP BY p.id HAVING p.meso <> coalesce(sum(g.delta), 0)`);
  checks.mesoLedger = { ok: ledger.rowCount === 0, detail: ledger.rows.slice(0, 5) };

  // 3. 경매장에 올라간 아이템(listed)은 열린 매물이 정확히 하나 있고, 판매자가 주인이다
  const listed = await one(`
    SELECT count(*) FILTER (WHERE l.id IS NULL OR l.seller_id <> i.owner_id OR l.qty<>i.qty OR l.template_id<>i.template_id) AS broken, count(*) AS total
    FROM item_instances i
    LEFT JOIN listings l ON l.instance_id = i.id AND l.status = 'active'
    WHERE i.location = 'listed'`);
  const orphan = await one(`
    SELECT count(*) AS n FROM listings l JOIN item_instances i ON i.id = l.instance_id
    WHERE l.status = 'active' AND i.location <> 'listed'`);
  checks.listedItems = { ok: listed.broken === 0 && orphan.n === 0, detail: { ...listed, activeNotListed: orphan.n } };

  // 4. 수령 대기(pending) 아이템은 그 주인이 아직 받지 않은 닫힌 매물에서 왔다
  const pending = await one(`
    SELECT count(*) AS total, count(*) FILTER (WHERE NOT EXISTS (
      SELECT 1 FROM listings l WHERE l.instance_id = i.id AND l.qty=i.qty AND l.template_id=i.template_id AND l.status <> 'active' AND (
        l.status = 'sold' AND l.buyer_id = i.owner_id AND l.buyer_claimed_at IS NULL
        OR l.status IN ('cancelled', 'expired') AND l.seller_id = i.owner_id AND l.seller_claimed_at IS NULL))) AS broken
    FROM item_instances i WHERE i.location = 'pending'`);
  checks.pendingItems = { ok: pending.broken === 0, detail: pending };

  // 5. 같은 인스턴스를 재판매할 수 있으므로 마지막 구매자가 현재 주인이다.
  const sold = await one(`
    SELECT count(*) AS broken
    FROM (
      SELECT DISTINCT ON (instance_id) instance_id, buyer_id
      FROM listings WHERE status = 'sold'
      ORDER BY instance_id, closed_at DESC, id DESC
    ) l JOIN item_instances i ON i.id = l.instance_id
    WHERE i.owner_id IS DISTINCT FROM l.buyer_id`);
  checks.soldOwner = { ok: sold.broken === 0, detail: sold };

  // 분할과 합산으로 행 수가 달라져도 종류별 지급량과 현재 총량은 같아야 한다.
  const supply =
    await pool.query(`WITH issued AS (SELECT template_id,sum(qty) AS n FROM item_supply GROUP BY template_id),
    actual AS (SELECT template_id,sum(qty) AS n FROM item_instances GROUP BY template_id)
    SELECT template_id,issued.n AS issued,actual.n AS actual FROM issued FULL JOIN actual USING(template_id)
    WHERE issued.n IS DISTINCT FROM actual.n`);
  checks.itemSupply = { ok: supply.rowCount === 0, detail: supply.rows.slice(0, 5) };
  const split = await one(`WITH parts AS (
    SELECT source_listing_id,sum(qty) qty,sum(fee) fee FROM listings WHERE source_listing_id IS NOT NULL GROUP BY source_listing_id)
    SELECT count(*) AS broken FROM listings l LEFT JOIN parts p ON p.source_listing_id=l.id
    WHERE l.source_listing_id IS NULL AND (l.split_qty<>coalesce(p.qty,0)
      OR (l.split_qty>0 AND coalesce(p.fee,0)+coalesce(l.fee,0) <>
        (l.split_qty + CASE WHEN l.status='sold' THEN l.qty ELSE 0 END)::bigint*l.unit_price/20))`);
  checks.splitSales = { ok: split.broken === 0, detail: split };

  return { ok: Object.values(checks).every((c) => c.ok), checks };
}

if (import.meta.main) {
  const result = await audit();
  console.log(JSON.stringify(result, null, 2));
  await pool.end();
  process.exitCode = result.ok ? 0 : 1;
}
