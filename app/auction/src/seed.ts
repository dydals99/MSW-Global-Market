// DB를 비우고 아이템 종류, 시드 판매자, 매물을 넣는다.
// node src/seed.ts [매물 수]   (기본 10000)
import { loadCatalog, LANGS } from "./catalog.ts";
import { rules } from "./config.ts";
import { pool, transaction } from "./db.ts";
import { makeListings, makeSellers, SeedRandom, type SeedListing } from "./seed_listings.ts";

const SEED = 2011;
const SELLER_COUNT = 300;

export async function seed(target: number) {
  const catalog = loadCatalog();
  const rng = new SeedRandom(SEED);
  const sellers = makeSellers(rng, SELLER_COUNT);
  const listings: SeedListing[] = [];
  let firstRound = 0;
  for (let round = 0; listings.length < target; round++) {
    for (const item of catalog) {
      listings.push(...makeListings(rng, item, sellers.length));
    }
    if (round === 0) {
      firstRound = listings.length;
    }
  }
  listings.length = target;

  const now = Date.now();
  const MINUTE = 60_000;
  const listingMs = rules.listingDays * 24 * 60 * MINUTE;

  await transaction(async (db) => {
    await db.query(
      "TRUNCATE players, item_templates, item_names, item_instances, item_supply, listings, meso_ledger, wishlist, processed_requests RESTART IDENTITY CASCADE",
    );

    await db.query(
      `INSERT INTO item_templates (id, tab, type, job, req_level, stackable, options)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::int[], $6::bool[], $7::jsonb[])`,
      [
        catalog.map((t) => t.id),
        catalog.map((t) => t.tab),
        catalog.map((t) => t.type),
        catalog.map((t) => t.job),
        catalog.map((t) => t.reqLevel),
        catalog.map((t) => t.tab === "consume"),
        catalog.map((t) => JSON.stringify(t.options)),
      ],
    );

    const names = catalog.flatMap((t) => LANGS.filter((l) => t.names[l]).map((l) => [t.id, l, t.names[l]!]));
    await db.query(
      "INSERT INTO item_names (item_id, lang, name) SELECT * FROM unnest($1::text[], $2::text[], $3::text[])",
      [names.map((n) => n[0]), names.map((n) => n[1]), names.map((n) => n[2])],
    );

    const sellerIds = sellers.map((_, i) => `seed:${i + 1}`);
    await db.query("INSERT INTO players (id, name) SELECT * FROM unnest($1::text[], $2::text[])", [sellerIds, sellers]);

    // 아이템 인스턴스와 매물을 같은 순서로 넣고, 돌려받은 인스턴스 id로 매물을 잇는다.
    const CHUNK = 2000;
    for (let start = 0; start < listings.length; start += CHUNK) {
      const part = listings.slice(start, start + CHUNK);
      const created = part.map((l) => new Date(now - l.minutesAgo * MINUTE));
      const instances = await db.query(
        `INSERT INTO item_instances (template_id, owner_id, qty, grade, add_grade, potential, add_potential, location, created_at)
       SELECT t, o, q, g, a, p, ap, 'listed', c
       FROM unnest($1::text[], $2::text[], $3::int[], $4::smallint[], $5::smallint[], $6::jsonb[], $7::jsonb[], $8::timestamptz[])
         WITH ORDINALITY AS u(t, o, q, g, a, p, ap, c, n)
       ORDER BY n
       RETURNING id`,
        [
          part.map((l) => l.templateId),
          part.map((l) => sellerIds[l.seller]),
          part.map((l) => l.qty),
          part.map((l) => l.grade),
          part.map((l) => l.addGrade),
          part.map((l) => JSON.stringify(l.potential)),
          part.map((l) => JSON.stringify(l.addPotential)),
          created,
        ],
      );
      await db.query(
        `INSERT INTO listings (instance_id, seller_id, template_id, unit_price, qty, grade, add_grade, created_at, expires_at)
       SELECT * FROM unnest($1::bigint[], $2::text[], $3::text[], $4::bigint[], $5::int[], $6::smallint[], $7::smallint[],
                            $8::timestamptz[], $9::timestamptz[])`,
        [
          instances.rows.map((r) => r.id),
          part.map((l) => sellerIds[l.seller]),
          part.map((l) => l.templateId),
          // 시세 계산이 상한을 넘으면 상한으로 맞춘다(예상 밖의 데이터: 9,999,999,999 메소)
          part.map((l) => Math.min(l.unitPrice, rules.maxPrice)),
          part.map((l) => l.qty),
          part.map((l) => l.grade),
          part.map((l) => l.addGrade),
          created,
          created.map((c) => new Date(c.getTime() + listingMs)),
        ],
      );
    }
    await db.query("INSERT INTO item_supply SELECT template_id, sum(qty) FROM item_instances GROUP BY template_id");
  });

  return pool
    .query(
      `SELECT (SELECT count(*) FROM item_templates) AS templates, (SELECT count(*) FROM item_names) AS names,
          (SELECT count(*) FROM players) AS players, (SELECT count(*) FROM listings) AS listings,
          (SELECT count(*) FROM listings WHERE unit_price = $1) AS capped`,
      [rules.maxPrice],
    )
    .then((counts) => ({ firstRound, ...counts.rows[0] }));
}

if (import.meta.main) {
  console.log(await seed(Number(process.argv[2] ?? 10000)));
  await pool.end();
}
