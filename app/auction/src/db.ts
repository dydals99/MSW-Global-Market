import pg from "pg";
import { config } from "./config.ts";

// bigint(int8)를 문자열 대신 숫자로 받는다. 메소 상한(9,999,999,999 × 수량)은 2^53보다 작다.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10, connectionTimeoutMillis: 2000 });

export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  // 쿼리 사이에 연결이 끊겨도 오류 이벤트가 프로세스를 종료하지 않게 한다.
  let broken = false;
  const disconnected = () => {
    broken = true;
  };
  client.on("error", disconnected);
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    // 연결이 사라졌다면 최초 오류를 보존하고 이 연결은 풀에서 폐기한다.
    if (!broken) await client.query("ROLLBACK").catch(disconnected);
    throw error;
  } finally {
    client.off("error", disconnected);
    client.release(broken);
  }
}
