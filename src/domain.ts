// Pure order rules: no database, no HTTP. This is what the unit tests cover.
import type { OrderDto, OrderItemDto } from "./dto.js";

export type Status = OrderDto["status"];

const NEXT: Record<Status, readonly Status[]> = {
  pending: ["paid", "cancelled"],
  paid: ["shipped", "cancelled"],
  shipped: [],
  cancelled: [],
};

export const canMove = (from: Status, to: Status) => NEXT[from].includes(to);

export const total = (list: OrderItemDto[]) => list.reduce((sum, i) => sum + i.quantity * i.price, 0);

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
