import { describe, expect, it } from "vitest";
import { canMove, total } from "../src/domain/order.rules.js";
import { CreateOrderDto, UpdateOrderDto } from "../src/dto/order.dto.js";

const valid = { customer: { name: "Asha", email: "asha@example.com" }, items: [{ product: "Kurta", quantity: 2, price: 500 }] };

describe("status rules", () => {
  it("allows the normal path and cancelling before shipping", () => {
    expect(canMove("pending", "paid")).toBe(true);
    expect(canMove("paid", "shipped")).toBe(true);
    expect(canMove("pending", "cancelled")).toBe(true);
    expect(canMove("paid", "cancelled")).toBe(true);
  });

  it("blocks skipping payment and leaving a final state", () => {
    expect(canMove("pending", "shipped")).toBe(false);
    expect(canMove("shipped", "cancelled")).toBe(false);
    expect(canMove("cancelled", "paid")).toBe(false);
  });
});

describe("totals and validation", () => {
  it("adds line items in whole paise", () => {
    expect(total([{ product: "a", quantity: 3, price: 10 }, { product: "b", quantity: 1, price: 5 }])).toBe(35);
  });

  it.each([
    ["no items", { ...valid, items: [] }],
    ["zero quantity", { ...valid, items: [{ product: "a", quantity: 0, price: 1 }] }],
    ["fractional price", { ...valid, items: [{ product: "a", quantity: 1, price: 9.99 }] }],
    ["bad email", { ...valid, customer: { name: "A", email: "nope" } }],
    ["a client-chosen total", { ...valid, total: 1 }],
    ["a client-chosen status", { ...valid, status: "paid" }],
  ])("rejects %s", (_label, body) => {
    expect(CreateOrderDto.safeParse(body).success).toBe(false);
  });

  it("rejects an empty update and cancelling through PATCH", () => {
    expect(UpdateOrderDto.safeParse({}).success).toBe(false);
    expect(UpdateOrderDto.safeParse({ status: "cancelled" }).success).toBe(false);
  });
});
