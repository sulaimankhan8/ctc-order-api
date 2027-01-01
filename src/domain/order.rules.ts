import type { OrderDto, OrderItemDto } from "../dto/order.dto.js";

export type Status = OrderDto["status"];

const NEXT: Record<Status, readonly Status[]> = {
  pending: ["paid", "cancelled"],
  paid: ["shipped", "cancelled"],
  shipped: [],
  cancelled: [],
};

export const canMove = (from: Status, to: Status) => NEXT[from].includes(to);

export const total = (list: OrderItemDto[]) => list.reduce((sum, i) => sum + i.quantity * i.price, 0);
