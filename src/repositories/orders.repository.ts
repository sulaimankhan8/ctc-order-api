import type { Queryable } from "../db/index.js";
import type { Status } from "../domain/order.rules.js";
import type { CreateOrderDto, OrderDto, OrderItemDto } from "../dto/order.dto.js";

function toOrder(row: any, items: any[]): OrderDto {
  return {
    id: row.id,
    customer: { name: row.customer_name, email: row.customer_email },
    items: items.map((i) => ({ product: i.product, quantity: i.quantity, price: Number(i.price) })),
    total: Number(row.total),
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function findOrder(q: Queryable, id: string, lock = false): Promise<OrderDto | null> {
  const { rows } = await q.query(`SELECT * FROM orders WHERE id = $1${lock ? " FOR UPDATE" : ""}`, [id]);
  if (!rows[0]) return null;
  const items = await q.query(
    "SELECT product, quantity, price FROM order_items WHERE order_id = $1 ORDER BY position",
    [id],
  );
  return toOrder(rows[0], items.rows);
}

export async function listOrders(q: Queryable, limit: number, offset: number, status?: Status): Promise<OrderDto[]> {
  const { rows } = await q.query(
    `SELECT * FROM orders WHERE ($3::text IS NULL OR status = $3)
     ORDER BY created_at DESC, id LIMIT $1 OFFSET $2`,
    [limit, offset, status ?? null],
  );
  if (!rows.length) return [];
  const items = await q.query(
    "SELECT * FROM order_items WHERE order_id = ANY($1::uuid[]) ORDER BY position",
    [rows.map((r) => r.id)],
  );
  return rows.map((r) => toOrder(r, items.rows.filter((i) => i.order_id === r.id)));
}

export async function replaceItems(q: Queryable, orderId: string, items: OrderItemDto[]) {
  await q.query("DELETE FROM order_items WHERE order_id = $1", [orderId]);
  for (const [position, i] of items.entries()) {
    await q.query(
      "INSERT INTO order_items (order_id, position, product, quantity, price) VALUES ($1,$2,$3,$4,$5)",
      [orderId, position, i.product, i.quantity, i.price],
    );
  }
}

export async function insertOrder(q: Queryable, id: string, input: CreateOrderDto, total: number) {
  await q.query(
    "INSERT INTO orders (id, customer_name, customer_email, status, total) VALUES ($1,$2,$3,'pending',$4)",
    [id, input.customer.name, input.customer.email, total],
  );
  await replaceItems(q, id, input.items);
}

export async function saveOrder(q: Queryable, order: Pick<OrderDto, "id" | "customer" | "status" | "total">) {
  await q.query(
    "UPDATE orders SET customer_name=$2, customer_email=$3, status=$4, total=$5, updated_at=now() WHERE id=$1",
    [order.id, order.customer.name, order.customer.email, order.status, order.total],
  );
}
