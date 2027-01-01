import { createHash, randomUUID } from "node:crypto";
import type { Db, Queryable } from "../db/index.js";
import { canMove, total, type Status } from "../domain/order.rules.js";
import type { CreateOrderDto, OrderDto, UpdateOrderDto } from "../dto/order.dto.js";
import { HttpError } from "../errors/http.error.js";
import { claimKey, findKey, linkKey } from "../repositories/idempotency.repository.js";
import { findOrder, insertOrder, listOrders, replaceItems, saveOrder } from "../repositories/orders.repository.js";

async function load(q: Queryable, id: string, lock = false): Promise<OrderDto> {
  const order = await findOrder(q, id, lock);
  if (!order) throw new HttpError(404, "not_found", "Order not found");
  return order;
}

export function orderService(db: Db) {
  return {
    async create(input: CreateOrderDto, idempotencyKey?: string): Promise<{ order: OrderDto; replayed: boolean }> {
      const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      return db.transaction(async (tx) => {
        if (idempotencyKey && !(await claimKey(tx, idempotencyKey, hash))) {
          const previous = await findKey(tx, idempotencyKey);
          if (previous.request_hash !== hash)
            throw new HttpError(422, "idempotency_key_reused", "This key was used with a different request body");
          return { order: await load(tx, previous.order_id), replayed: true };
        }

        const id = randomUUID();
        await insertOrder(tx, id, input, total(input.items));
        if (idempotencyKey) await linkKey(tx, idempotencyKey, id);
        return { order: await load(tx, id), replayed: false };
      });
    },

    get: (id: string) => load(db, id),

    list: (limit: number, offset: number, status?: Status) => listOrders(db, limit, offset, status),

    update(id: string, change: UpdateOrderDto): Promise<OrderDto> {
      return db.transaction(async (tx) => {
        const current = await load(tx, id, true);
        if (current.status === "cancelled")
          throw new HttpError(409, "invalid_state", "A cancelled order cannot be changed");
        if ((change.items || change.customer) && current.status !== "pending")
          throw new HttpError(409, "invalid_state", "Customer and items can only change while the order is pending");
        if (change.status && !canMove(current.status, change.status))
          throw new HttpError(409, "invalid_transition", `Cannot move from ${current.status} to ${change.status}`);

        if (change.items) await replaceItems(tx, id, change.items);
        await saveOrder(tx, {
          id,
          customer: change.customer ?? current.customer,
          status: change.status ?? current.status,
          total: change.items ? total(change.items) : current.total,
        });
        return load(tx, id);
      });
    },

    cancel(id: string): Promise<OrderDto> {
      return db.transaction(async (tx) => {
        const current = await load(tx, id, true);
        if (current.status === "cancelled") return current;
        if (!canMove(current.status, "cancelled"))
          throw new HttpError(409, "invalid_transition", `A ${current.status} order cannot be cancelled`);
        await saveOrder(tx, { ...current, status: "cancelled" });
        return load(tx, id);
      });
    },
  };
}

export type OrderService = ReturnType<typeof orderService>;
