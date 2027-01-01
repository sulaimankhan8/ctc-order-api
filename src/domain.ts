// Pure order rules: no database, no HTTP. This is what the unit tests cover.
import { z } from "zod";

export const STATUSES = ["pending", "paid", "shipped", "cancelled"] as const;
export type Status = (typeof STATUSES)[number];

const NEXT: Record<Status, readonly Status[]> = {
  pending: ["paid", "cancelled"],
  paid: ["shipped", "cancelled"],
  shipped: [],
  cancelled: [],
};

export const canMove = (from: Status, to: Status) => NEXT[from].includes(to);

const customer = z.strictObject({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254),
});

// Money is an integer in the smallest unit (paise), so totals never suffer float rounding.
const item = z.strictObject({
  product: z.string().trim().min(1).max(200),
  quantity: z.int().min(1).max(10_000),
  price: z.int().min(0).max(100_000_000),
});

const items = z.array(item).min(1).max(100);

export const createOrderSchema = z.strictObject({ customer, items });

export const updateOrderSchema = z
  .strictObject({
    customer: customer.optional(),
    items: items.optional(),
    // Cancelling has its own endpoint, so it is not a status you can PATCH to.
    status: z.enum(["paid", "shipped"]).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Send at least one field to update" });

export type CreateOrder = z.infer<typeof createOrderSchema>;
export type UpdateOrder = z.infer<typeof updateOrderSchema>;
export type Item = CreateOrder["items"][number];

export const total = (list: Item[]) => list.reduce((sum, i) => sum + i.quantity * i.price, 0);

export interface Order {
  id: string;
  customer: { name: string; email: string };
  items: Item[];
  total: number;
  status: Status;
  createdAt: string;
  updatedAt: string;
}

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
