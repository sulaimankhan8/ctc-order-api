// All SQL for orders. Every write happens inside a transaction.
import { createHash, randomUUID } from "node:crypto";
import type { Db, Queryable } from "./db.js";
import { canMove, HttpError, total, type Status } from "./domain.js";
import type { CreateOrderDto, OrderDto, OrderItemDto, UpdateOrderDto } from "./dto.js";

const notFound = () => new HttpError(404, "not_found", "Order not found");

async function load(q: Queryable, id: string, lock = false): Promise<OrderDto> {
  // FOR UPDATE makes concurrent updates of one order queue up instead of overwriting each other.
  const { rows } = await q.query(`SELECT * FROM orders WHERE id = $1${lock ? " FOR UPDATE" : ""}`, [id]);
  if (!rows[0]) throw notFound();
  const items = await q.query(
    "SELECT product, quantity, price FROM order_items WHERE order_id = $1 ORDER BY position",
    [id],
  );
  return toOrder(rows[0], items.rows);
}

function toOrder(row: any, items: any[]): OrderDto {
  return {
    id: row.id,
    customer: { name: row.customer_name, email: row.customer_email },
    // bigint columns arrive as strings from node-postgres.
    items: items.map((i) => ({ product: i.product, quantity: i.quantity, price: Number(i.price) })),
    total: Number(row.total),
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function insertItems(q: Queryable, orderId: string, items: OrderItemDto[]) {
  for (const [position, i] of items.entries()) {
    await q.query(
      "INSERT INTO order_items (order_id, position, product, quantity, price) VALUES ($1,$2,$3,$4,$5)",
      [orderId, position, i.product, i.quantity, i.price],
    );
  }
}

export function orderService(db: Db) {
  return {
    async create(input: CreateOrderDto, idempotencyKey?: string): Promise<{ order: OrderDto; replayed: boolean }> {
      const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      return db.transaction(async (tx) => {
        if (idempotencyKey) {
          // The primary key does the work: a second request with the same key waits here
          // until the first commits, then inserts nothing.
          const claim = await tx.query(
            "INSERT INTO idempotency_keys (key, request_hash) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING RETURNING key",
            [idempotencyKey, hash],
          );
          if (!claim.rows[0]) {
            const { rows } = await tx.query<{ request_hash: string; order_id: string }>(
              "SELECT request_hash, order_id FROM idempotency_keys WHERE key = $1",
              [idempotencyKey],
            );
            if (rows[0].request_hash !== hash)
              throw new HttpError(422, "idempotency_key_reused", "This key was used with a different request body");
            return { order: await load(tx, rows[0].order_id), replayed: true };
          }
        }

        const id = randomUUID();
        await tx.query(
          "INSERT INTO orders (id, customer_name, customer_email, status, total) VALUES ($1,$2,$3,'pending',$4)",
          [id, input.customer.name, input.customer.email, total(input.items)],
        );
        await insertItems(tx, id, input.items);
        if (idempotencyKey)
          await tx.query("UPDATE idempotency_keys SET order_id = $1 WHERE key = $2", [id, idempotencyKey]);
        return { order: await load(tx, id), replayed: false };
      });
    },

    get: (id: string) => load(db, id),

    async list(limit: number, offset: number, status?: Status): Promise<OrderDto[]> {
      const { rows } = await db.query(
        `SELECT * FROM orders WHERE ($3::text IS NULL OR status = $3)
         ORDER BY created_at DESC, id LIMIT $1 OFFSET $2`,
        [limit, offset, status ?? null],
      );
      if (!rows.length) return [];
      // One query for all items, not one per order.
      const items = await db.query(
        "SELECT * FROM order_items WHERE order_id = ANY($1::uuid[]) ORDER BY position",
        [rows.map((r) => r.id)],
      );
      return rows.map((r) => toOrder(r, items.rows.filter((i) => i.order_id === r.id)));
    },

    update(id: string, change: UpdateOrderDto): Promise<OrderDto> {
      return db.transaction(async (tx) => {
        const current = await load(tx, id, true);
        if (current.status === "cancelled")
          throw new HttpError(409, "invalid_state", "A cancelled order cannot be changed");
        if ((change.items || change.customer) && current.status !== "pending")
          throw new HttpError(409, "invalid_state", "Customer and items can only change while the order is pending");
        if (change.status && !canMove(current.status, change.status))
          throw new HttpError(409, "invalid_transition", `Cannot move from ${current.status} to ${change.status}`);

        if (change.items) {
          await tx.query("DELETE FROM order_items WHERE order_id = $1", [id]);
          await insertItems(tx, id, change.items);
        }
        const customer = change.customer ?? current.customer;
        await tx.query(
          `UPDATE orders SET customer_name=$2, customer_email=$3, status=$4, total=$5, updated_at=now() WHERE id=$1`,
          [id, customer.name, customer.email, change.status ?? current.status, change.items ? total(change.items) : current.total],
        );
        return load(tx, id);
      });
    },

    cancel(id: string): Promise<OrderDto> {
      return db.transaction(async (tx) => {
        const current = await load(tx, id, true);
        // Cancelling twice is harmless, so a client can safely retry.
        if (current.status === "cancelled") return current;
        if (!canMove(current.status, "cancelled"))
          throw new HttpError(409, "invalid_transition", `A ${current.status} order cannot be cancelled`);
        await tx.query("UPDATE orders SET status='cancelled', updated_at=now() WHERE id=$1", [id]);
        return load(tx, id);
      });
    },
  };
}
