import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { openDb, type Db } from "../src/db/index.js";
import { purgeExpiredKeys } from "../src/repositories/idempotency.repository.js";

const KEY = "test-key";
const body = { customer: { name: "Asha", email: "asha@example.com" }, items: [{ product: "Kurta", quantity: 2, price: 500 }] };

let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  db = await openDb();
  app = createApp(db, { apiKey: KEY, rateLimit: 1000 });
}, 30_000);
afterAll(() => db.close());

const post = (path: string) => request(app).post(path).set("x-api-key", KEY);
const patch = (path: string) => request(app).patch(path).set("x-api-key", KEY);
const get = (path: string) => request(app).get(path).set("x-api-key", KEY);
const create = async () => (await post("/orders").send(body).expect(201)).body;

describe("orders API", () => {
  it("creates and reads an order, computing the total on the server", async () => {
    const order = await create();
    expect(order).toMatchObject({ status: "pending", total: 1000 });
    const read = await get(`/orders/${order.id}`).expect(200);
    expect(read.body).toEqual(order);
    const list = await get("/orders?status=pending&limit=100").expect(200);
    expect(list.body.data.map((o: any) => o.id)).toContain(order.id);
  });

  it("requires the API key", async () => {
    await request(app).post("/orders").send(body).expect(401);
    await request(app).get("/orders").set("x-api-key", "wrong").expect(401);
  });

  it("returns clear errors", async () => {
    const bad = await post("/orders").send({ customer: body.customer, items: [] }).expect(400);
    expect(bad.body.error).toMatchObject({ code: "validation_error", details: [{ field: "items" }] });
    const broken = await post("/orders").set("content-type", "application/json").send("{oops").expect(400);
    expect(broken.body.error.code).toBe("invalid_json");
    await get("/orders/not-a-uuid").expect(404);
    await get("/orders/00000000-0000-4000-8000-000000000000").expect(404);
  });

  it("updates items while pending, then locks them once paid", async () => {
    const { id } = await create();
    const edited = await patch(`/orders/${id}`).send({ items: [{ product: "Saree", quantity: 1, price: 2500 }] }).expect(200);
    expect(edited.body.total).toBe(2500);
    await patch(`/orders/${id}`).send({ status: "shipped" }).expect(409);
    await patch(`/orders/${id}`).send({ status: "paid" }).expect(200);
    await patch(`/orders/${id}`).send({ items: body.items }).expect(409);
    await patch(`/orders/${id}`).send({ status: "shipped" }).expect(200);
    await post(`/orders/${id}/cancel`).expect(409);
  });

  it("cancels, and cancelling again is harmless", async () => {
    const { id } = await create();
    expect((await post(`/orders/${id}/cancel`).expect(200)).body.status).toBe("cancelled");
    await post(`/orders/${id}/cancel`).expect(200);
    await patch(`/orders/${id}`).send({ status: "paid" }).expect(409);
  });

  it("does not create a duplicate for a repeated idempotency key", async () => {
    const send = () => post("/orders").set("Idempotency-Key", "abc-1").send(body);
    const [a, b] = await Promise.all([send(), send()]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.id).toBe(b.body.id);
    const other = await post("/orders")
      .set("Idempotency-Key", "abc-1")
      .send({ ...body, items: [{ product: "Other", quantity: 1, price: 1 }] })
      .expect(422);
    expect(other.body.error.code).toBe("idempotency_key_reused");
  });

  it("forgets an idempotency key after 30 days", async () => {
    const send = () => post("/orders").set("Idempotency-Key", "old-1").send(body);
    const age = (days: number) =>
      db.query(`UPDATE idempotency_keys SET created_at = now() - interval '${days} days' WHERE key = 'old-1'`);
    const first = await send().expect(201);
    await age(29);
    expect((await send().expect(200)).body.id).toBe(first.body.id);
    await age(31);
    expect((await send().expect(201)).body.id).not.toBe(first.body.id);
    await age(31);
    await purgeExpiredKeys(db);
    expect((await db.query("SELECT 1 FROM idempotency_keys WHERE key = 'old-1'")).rows).toHaveLength(0);
  });

  it("serves Swagger with schemas built from the DTOs", async () => {
    const page = await request(app).get("/docs/").expect(200);
    expect(page.text).toContain("swagger-ui");
    const spec = (await request(app).get("/openapi.json").expect(200)).body;
    expect(Object.keys(spec.components.schemas)).toEqual(["CreateOrderDto", "UpdateOrderDto", "OrderDto", "OrderListDto", "ErrorDto"]);
    expect(spec.components.schemas.CreateOrderDto.required).toEqual(["customer", "items"]);
  });

  it("counts one client once even when the proxy address changes", async () => {
    const limited = createApp(db, { apiKey: KEY, rateLimit: 1 });
    const write = (proxy: string) =>
      request(limited).post("/orders").set("cf-connecting-ip", "203.0.113.7").set("x-forwarded-for", proxy).send(body);
    await write("10.0.0.1").expect(401);
    await write("10.0.0.2").expect(429);
  });

  it("limits writes but not reads", async () => {
    const limited = createApp(db, { apiKey: KEY, rateLimit: 2 });
    const write = () => request(limited).post("/orders").set("x-api-key", KEY).send(body);
    await write().expect(201);
    await write().expect(201);
    const third = await write().expect(429);
    expect(Number(third.headers["retry-after"])).toBeGreaterThan(0);
    await request(limited).get("/orders").set("x-api-key", KEY).expect(200);
  });
});
