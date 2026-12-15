// 설정. 비밀 값은 app/.env에서 읽고, 같은 이름의 환경 변수가 있으면 그것을 쓴다.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ENV_PATH = fileURLToPath(new URL("../../.env", import.meta.url));

function readEnv(): Record<string, string> {
  const values: Record<string, string> = {};
  if (existsSync(ENV_PATH)) {
    for (const line of readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
      const at = line.indexOf("=");
      if (at > 0 && !line.startsWith("#")) {
        values[line.slice(0, at).trim()] = line.slice(at + 1).trim();
      }
    }
  }
  return values;
}

const env = { ...readEnv(), ...process.env };

function required(name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`${ENV_PATH}에 ${name}가 없다`);
  }
  return value;
}

// 같은 PostgreSQL 안의 다른 DB 주소. 테스트는 auction_test를 쓴다(AUCTION_DB_NAME).
export function databaseUrlFor(name: string): string {
  return `postgres://auction:${encodeURIComponent(required("AUCTION_DB_PASSWORD"))}@127.0.0.1:5433/${name}`;
}

export const config = {
  databaseUrl: env.AUCTION_DATABASE_URL ?? databaseUrlFor(env.AUCTION_DB_NAME ?? "auction"),
  redisUrl: env.AUCTION_REDIS_URL ?? "redis://127.0.0.1:6379",
  get apiKey(): string {
    return required("AUCTION_KEY");
  },
  port: Number(env.AUCTION_PORT ?? 8791),
};

// 게임 규칙
export const rules = {
  listingDays: 7, // 매물이 경매장에 남아 있는 기간
  feeRate: 0.05, // 팔렸을 때 판매 대금에서 떼는 수수료
  startingMeso: 500_000_000, // 첫 입장에만 지급. 기존 잔액은 장부에 보존한다.
  maxPrice: 9_999_999_999, // 개당 가격 상한
};
