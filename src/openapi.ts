// The Swagger document. Schemas are generated from the DTOs, so the docs cannot drift from validation.
import { z } from "zod";
import { CreateOrderDto, ErrorDto, OrderDto, OrderListDto, STATUSES, UpdateOrderDto } from "./dto.js";

const schema = (dto: z.ZodType) => z.toJSONSchema(dto, { target: "openapi-3.0", io: "input" });

const json = (dto: string, example?: unknown) => ({
  "application/json": { schema: { $ref: `#/components/schemas/${dto}` }, ...(example ? { example } : {}) },
});

const body = (dto: string, example: unknown) => ({ required: true, content: json(dto, example) });

const idParam = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };

/** Success codes name their DTO; every error code returns ErrorDto. */
const responses = (success: Record<number, [description: string, dto: string]>, errors: Record<number, string>) =>
  Object.fromEntries([
    ...Object.entries(success).map(([code, [description, dto]]) => [code, { description, content: json(dto) }]),
    ...Object.entries(errors).map(([code, description]) => [code, { description, content: json("ErrorDto") }]),
  ]);

const auth = { 401: "Missing or wrong API key" };
const write = { ...auth, 429: "Too many writes" };

export const openapi = {
  openapi: "3.0.3",
  info: {
    title: "Order Management API",
    version: "1.0.0",
    description: "Prices and totals are integers in paise. Click Authorize and enter the API key.",
  },
  tags: [{ name: "Orders" }, { name: "Health" }],
  components: {
    securitySchemes: { apiKey: { type: "apiKey", in: "header", name: "x-api-key" } },
    schemas: {
      CreateOrderDto: schema(CreateOrderDto),
      UpdateOrderDto: schema(UpdateOrderDto),
      OrderDto: schema(OrderDto),
      OrderListDto: schema(OrderListDto),
      ErrorDto: schema(ErrorDto),
    },
  },
  security: [{ apiKey: [] }],
  paths: {
    "/health": {
      get: { tags: ["Health"], summary: "Liveness and database check", security: [], responses: { 200: { description: "OK" } } },
    },
    "/orders": {
      get: {
        tags: ["Orders"],
        summary: "List orders, newest first",
        parameters: [
          { name: "status", in: "query", schema: { type: "string", enum: [...STATUSES] } },
          { name: "limit", in: "query", schema: { type: "integer", default: 20, minimum: 1, maximum: 100 } },
          { name: "offset", in: "query", schema: { type: "integer", default: 0, minimum: 0 } },
        ],
        responses: responses({ 200: ["A page of orders", "OrderListDto"] }, { 400: "Bad query", ...auth }),
      },
      post: {
        tags: ["Orders"],
        summary: "Create an order",
        parameters: [{ name: "Idempotency-Key", in: "header", schema: { type: "string", maxLength: 200 } }],
        requestBody: body("CreateOrderDto", {
          customer: { name: "Asha Rao", email: "asha@example.com" },
          items: [{ product: "Linen kurta", quantity: 2, price: 149900 }],
        }),
        responses: responses(
          { 201: ["Created", "OrderDto"], 200: ["Same key and body seen before: the original order", "OrderDto"] },
          { 400: "Validation error", 422: "Key reused with a different body", ...write },
        ),
      },
    },
    "/orders/{id}": {
      get: {
        tags: ["Orders"],
        summary: "Read one order",
        parameters: [idParam],
        responses: responses({ 200: ["The order", "OrderDto"] }, { 404: "Not found", ...auth }),
      },
      patch: {
        tags: ["Orders"],
        summary: "Update customer or items (pending only), or move to paid or shipped",
        parameters: [idParam],
        requestBody: body("UpdateOrderDto", { status: "paid" }),
        responses: responses(
          { 200: ["Updated", "OrderDto"] },
          { 400: "Validation error", 404: "Not found", 409: "Not allowed in this state", ...write },
        ),
      },
    },
    "/orders/{id}/cancel": {
      post: {
        tags: ["Orders"],
        summary: "Cancel an order (safe to repeat)",
        parameters: [idParam],
        responses: responses({ 200: ["Cancelled", "OrderDto"] }, { 404: "Not found", 409: "Already shipped", ...write }),
      },
    },
  },
};
