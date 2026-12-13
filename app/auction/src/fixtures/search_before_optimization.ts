// 인덱스 비교용으로 고정한 최적화 전 검색 함수. 운영 SQL이 바뀌어도 이 기준은 유지한다.
import { pool } from "../db.ts";
import type { SearchQuery } from "../queries.ts";

const LISTING_COLUMNS = `
  l.id, l.template_id AS "itemId", l.unit_price AS "unitPrice", l.qty, l.grade, l.add_grade AS "addGrade",
  i.potential, i.add_potential AS "addPotential", p.name AS seller,
  floor(extract(epoch FROM l.created_at))::bigint AS "listedAt"`;

export async function search(q: SearchQuery) {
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
    const match = q.exact ? `lower(n.name) = ${arg(name)}` : `strpos(lower(n.name), ${arg(name)}) > 0`;
    where.push(`EXISTS (SELECT 1 FROM item_names n WHERE n.item_id = l.template_id AND ${match})`);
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
  const [rows, count] = await Promise.all([
    pool.query(
      `SELECT ${LISTING_COLUMNS}
       FROM listings l
       JOIN item_templates t ON t.id = l.template_id
       JOIN item_instances i ON i.id = l.instance_id
       JOIN players p ON p.id = l.seller_id
       WHERE ${filter}
       ORDER BY l.created_at DESC, l.id DESC LIMIT $${n + 1} OFFSET $${n + 2}`,
      [...args, pageSize, (page - 1) * pageSize],
    ),
    pool.query(
      `SELECT count(*)::int AS total FROM listings l JOIN item_templates t ON t.id = l.template_id WHERE ${filter}`,
      args,
    ),
  ]);
  return { total: count.rows[0].total as number, page, pageSize, listings: rows.rows };
}
