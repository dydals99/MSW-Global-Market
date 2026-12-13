// 읽기 전용 조회: 검색, 가방, 완료 탭, 찜목록.
import { pool } from "./db.ts";

export type SearchQuery = {
  tab?: string;
  job?: string; // 'common'이면 공용만, 아니면 그 직업이 낄 수 있는 것
  type?: string;
  minLevel?: number;
  maxLevel?: number;
  name?: string; // 어느 언어의 이름이든 찾는다
  exact?: boolean;
  grade?: number;
  addGrade?: number;
  minPrice?: number;
  maxPrice?: number;
  stats?: { name: string; min: number }[];
  statAnd?: boolean;
  listingIds?: number[]; // 찜목록
  page?: number; // 1부터
  pageSize?: number;
};

const LISTING_COLUMNS = `
  l.id, l.template_id AS "itemId", l.unit_price AS "unitPrice", l.qty, l.grade, l.add_grade AS "addGrade",
  i.potential, i.add_potential AS "addPotential", p.name AS seller,
  floor(extract(epoch FROM l.created_at))::bigint AS "listedAt"`;

export async function search(q: SearchQuery) {
  return (await searchWithExpiry(q)).result;
}

export async function searchWithExpiry(q: SearchQuery) {
  // 조건을 SQL 매개변수로 쌓는다. 최근 등록순으로, 한 쪽(pageSize)만 돌려준다.
  const where = ["l.status = 'active'", "l.expires_at > now()"];
  const args: unknown[] = [];
  const arg = (value: unknown) => {
    args.push(value);
    return `$${args.length}`;
  };
  if (q.tab) where.push(`t.tab = ${arg(q.tab)}`);
  if (q.type) where.push(`t.type = ${arg(q.type)}`);
  if (q.job === "common") where.push("t.job = 'common'");
  else if (q.job) where.push(`${arg(q.job)} = ANY (string_to_array(t.job, '|'))`);
  if (q.minLevel != null) where.push(`t.req_level >= ${arg(q.minLevel)}`);
  if (q.maxLevel != null) where.push(`t.req_level <= ${arg(q.maxLevel)}`);
  if (q.grade != null) where.push(`l.grade = ${arg(q.grade)}`);
  if (q.addGrade != null) where.push(`l.add_grade = ${arg(q.addGrade)}`);
  if (q.minPrice != null) where.push(`l.unit_price >= ${arg(q.minPrice)}`);
  if (q.maxPrice != null) where.push(`l.unit_price <= ${arg(q.maxPrice)}`);
  if (q.listingIds) where.push(`l.id = ANY (${arg(q.listingIds)}::bigint[])`);
  if (q.name) {
    const name = q.name.toLowerCase();
    // LIKE의 특수 문자를 이스케이프해 기존의 리터럴 부분 일치 조건을 유지한다.
    const pattern = name.replace(/[!%_]/g, "!$&");
    const match = q.exact ? `lower(n.name) = ${arg(name)}` : `lower(n.name) LIKE ${arg(`%${pattern}%`)} ESCAPE '!'`;
    where.push(`t.id IN (SELECT n.item_id FROM item_names n WHERE ${match})`);
  }
  if (q.stats?.length) {
    // 기본 능력치가 조건 이상인 옵션 수. AND면 전부, OR면 하나 이상
    const hits = q.stats.map(
      (s) => `(EXISTS (SELECT 1 FROM jsonb_array_elements(t.options) o
                       WHERE o->>'name' = ${arg(s.name)} AND (o->>'value')::int >= ${arg(s.min)}))::int`,
    );
    where.push(`(${hits.join(" + ")}) ${q.statAnd ? `= ${q.stats.length}` : ">= 1"}`);
  }
  const pageSize = Math.min(Math.max(q.pageSize ?? 6, 1), 100);
  const page = Math.max(q.page ?? 1, 1);
  const filter = where.join(" AND ");
  const n = args.length;
  // 목록과 전체 건수, 만료 시점을 한 SQL 문에서 읽어 같은 스냅샷을 사용한다.
  const { rows } = await pool.query(
    `WITH page AS (
       SELECT ${LISTING_COLUMNS}, l.created_at AS sort_at
       FROM (
         SELECT l.* FROM listings l JOIN item_templates t ON t.id = l.template_id
         WHERE ${filter}
         ORDER BY l.created_at DESC, l.id DESC LIMIT $${n + 1} OFFSET $${n + 2}
       ) l
       JOIN item_instances i ON i.id = l.instance_id
       JOIN players p ON p.id = l.seller_id
     )
     SELECT count(*)::int AS total, min(l.expires_at) AS "expiresAt",
       (SELECT coalesce(jsonb_agg(to_jsonb(page) - 'sort_at' ORDER BY sort_at DESC, id DESC), '[]') FROM page) AS listings
     FROM listings l JOIN item_templates t ON t.id = l.template_id WHERE ${filter}`,
    [...args, pageSize, (page - 1) * pageSize],
  );
  const summary = rows[0] as { total: number; expiresAt: Date | null; listings: unknown[] };
  return {
    expiresAt: summary.expiresAt?.getTime() ?? null,
    result: { total: summary.total, page, pageSize, listings: summary.listings },
  };
}

export async function inventory(playerId: string) {
  const [items, meso] = await Promise.all([
    pool.query(
      `SELECT id, template_id AS "itemId", qty, grade, add_grade AS "addGrade", potential, add_potential AS "addPotential"
       FROM item_instances WHERE owner_id = $1 AND location = 'inventory' ORDER BY id`,
      [playerId],
    ),
    pool.query("SELECT meso FROM players WHERE id = $1", [playerId]),
  ]);
  return { meso: (meso.rows[0]?.meso ?? 0) as number, items: items.rows };
}

export async function completed(playerId: string) {
  // 완료 탭: 내가 판 것, 산 것, 취소·만료된 것. 받을 것이 남았는지 함께 준다.
  const r = await pool.query(
    `SELECT l.id, l.template_id AS "itemId", l.unit_price AS "unitPrice", l.qty, l.status, l.fee,
            CASE WHEN l.seller_id = $1 THEN 'sell' ELSE 'buy' END AS side,
            CASE WHEN l.seller_id = $1 THEN l.seller_claimed_at IS NULL ELSE l.buyer_claimed_at IS NULL END AS claimable,
            floor(extract(epoch FROM l.closed_at))::bigint AS "closedAt"
     FROM listings l
     WHERE (l.seller_id = $1 AND l.status <> 'active') OR l.buyer_id = $1
     ORDER BY l.closed_at DESC, l.id DESC LIMIT 100`,
    [playerId],
  );
  return { records: r.rows };
}

export async function mySelling(playerId: string) {
  // 판매 탭: 지금 올려 둔 매물
  const r = await pool.query(
    `SELECT ${LISTING_COLUMNS}, floor(extract(epoch FROM l.expires_at))::bigint AS "expiresAt"
     FROM listings l JOIN item_instances i ON i.id = l.instance_id JOIN players p ON p.id = l.seller_id
     WHERE l.seller_id = $1 AND l.status = 'active' ORDER BY l.created_at DESC`,
    [playerId],
  );
  return { listings: r.rows };
}

export async function setWish(playerId: string, listingId: number, on: boolean) {
  if (on) {
    await pool.query(
      `INSERT INTO wishlist (player_id, listing_id) SELECT $1, id FROM listings WHERE id = $2
       ON CONFLICT DO NOTHING`,
      [playerId, listingId],
    );
  } else {
    await pool.query("DELETE FROM wishlist WHERE player_id = $1 AND listing_id = $2", [playerId, listingId]);
  }
  return wishIds(playerId);
}

export async function wishIds(playerId: string) {
  const r = await pool.query("SELECT listing_id FROM wishlist WHERE player_id = $1 ORDER BY created_at", [playerId]);
  return { listingIds: r.rows.map((row) => row.listing_id as number) };
}
