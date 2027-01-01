// One small interface, two drivers: a real Postgres in production, and PGlite
// (Postgres compiled to WebAssembly) for tests and for running with no setup.
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";

export interface Queryable {
  query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Db extends Queryable {
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS orders (
  id             uuid PRIMARY KEY,
  customer_name  text NOT NULL,
  customer_email text NOT NULL,
  status         text NOT NULL CHECK (status IN ('pending','paid','shipped','cancelled')),
  total          bigint NOT NULL CHECK (total >= 0),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders (created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position int  NOT NULL,
  product  text NOT NULL,
  quantity int  NOT NULL CHECK (quantity > 0),
  price    bigint NOT NULL CHECK (price >= 0),
  PRIMARY KEY (order_id, position)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key          text PRIMARY KEY,
  request_hash text NOT NULL,
  order_id     uuid REFERENCES orders(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now()
);
`;

function postgres(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // Without this, an idle connection dropped by the server would crash the process.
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

function embedded(): Db {
  const lite = new PGlite();
  return {
    query: (sql, params) => lite.query(sql, params as any[]) as any,
    async exec(sql) {
      await lite.exec(sql);
    },
    transaction: (fn) =>
      lite.transaction((tx) => fn({ query: (s, p) => tx.query(s, p as any[]) as any })) as any,
    close: () => lite.close(),
  };
}

export async function openDb(url?: string): Promise<Db> {
  const db = url ? postgres(url) : embedded();
  await db.exec(SCHEMA);
  return db;
}
