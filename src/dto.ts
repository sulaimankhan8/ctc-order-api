// Data transfer objects: the exact shape of everything that enters and leaves the API.
// Each one is a Zod schema, used three ways: runtime validation, TypeScript type, Swagger schema.
import { z } from "zod";

export const STATUSES = ["pending", "paid", "shipped", "cancelled"] as const;

export const CustomerDto = z.strictObject({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254),
});

// Money is an integer in the smallest unit (paise), so totals never suffer float rounding.
export const OrderItemDto = z.strictObject({
  product: z.string().trim().min(1).max(200),
  quantity: z.int().min(1).max(10_000),
  price: z.int().min(0).max(100_000_000).describe("Unit price in paise"),
});

const items = z.array(OrderItemDto).min(1).max(100);

export const CreateOrderDto = z.strictObject({ customer: CustomerDto, items });

export const UpdateOrderDto = z
  .strictObject({
    customer: CustomerDto.optional(),
    items: items.optional(),
    // Cancelling has its own endpoint, so it is not a status you can PATCH to.
    status: z.enum(["paid", "shipped"]).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Send at least one field to update" });

export const ListOrdersQueryDto = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  status: z.enum(STATUSES).optional(),
});

export const OrderDto = z.object({
  id: z.uuid(),
  customer: CustomerDto,
  items: z.array(OrderItemDto),
  total: z.int().describe("Computed by the server, in paise"),
  status: z.enum(STATUSES),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const OrderListDto = z.object({ data: z.array(OrderDto), limit: z.int(), offset: z.int() });

export const ErrorDto = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
  }),
});

export type CreateOrderDto = z.infer<typeof CreateOrderDto>;
export type UpdateOrderDto = z.infer<typeof UpdateOrderDto>;
export type OrderItemDto = z.infer<typeof OrderItemDto>;
export type OrderDto = z.infer<typeof OrderDto>;
