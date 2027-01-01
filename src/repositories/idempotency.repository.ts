import type { Queryable } from "../db/index.js";

export async function claimKey(q: Queryable, key: string, hash: string): Promise<boolean> {
  const { rows } = await q.query(
    "INSERT INTO idempotency_keys (key, request_hash) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING RETURNING key",
    [key, hash],
  );
  return rows.length > 0;
}

export async function findKey(q: Queryable, key: string) {
  const { rows } = await q.query<{ request_hash: string; order_id: string }>(
    "SELECT request_hash, order_id FROM idempotency_keys WHERE key = $1",
    [key],
  );
  return rows[0];
}

export async function linkKey(q: Queryable, key: string, orderId: string) {
  await q.query("UPDATE idempotency_keys SET order_id = $1 WHERE key = $2", [orderId, key]);
}
