// migrations/*.sql을 이름 순서로 한 번씩 적용한다.
// node src/migrate.ts
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pool, transaction } from "./db.ts";

const DIR = fileURLToPath(new URL("../migrations/", import.meta.url));

export async function migrate(): Promise<string[]> {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const applied = new Set((await pool.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const done: string[] = [];
  for (const name of readdirSync(DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    if (applied.has(name)) {
      continue;
    }
    const sql = readFileSync(DIR + name, "utf8");
    await transaction(async (client) => {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
    });
    done.push(name);
  }
  return done;
}

if (import.meta.main) {
  for (const name of await migrate()) {
    console.log(`applied ${name}`);
  }
  await pool.end();
}
