import pg from "pg";
import type { Db } from "./types.js";

export function postgres(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  pool.on("error", (err) => console.error("idle postgres connection error", err.message));
  return {
    query: (sql, params) => pool.query(sql, params as any[]) as any,
    async exec(sql) {
      await pool.query(sql);
    },
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn({ query: (s, p) => client.query(s, p as any[]) as any });
        await client.query("COMMIT");
        return result;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
