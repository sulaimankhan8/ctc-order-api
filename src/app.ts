import express from "express";
import { z } from "zod";
import type { Db } from "./db.js";
import { createOrderSchema, HttpError, STATUSES, updateOrderSchema } from "./domain.js";
import { errorHandler, rateLimit, requireApiKey } from "./middleware.js";
import { docsPage, openapi } from "./openapi.js";
import { orderService } from "./orders.js";

export interface Config {
  apiKey: string;
  rateLimit?: number;
  rateWindowMs?: number;
}

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  status: z.enum(STATUSES).optional(),
});

// A malformed id can never match an order, so it is a 404 rather than a database error.
const orderId = (raw: unknown) => {
  const id = z.uuid().safeParse(raw);
  if (!id.success) throw new HttpError(404, "not_found", "Order not found");
  return id.data;
};

export function createApp(db: Db, config: Config) {
  const app = express();
  const service = orderService(db);

  app.disable("x-powered-by");
  app.set("trust proxy", 1); // behind the host's load balancer, so req.ip is the real client

  app.get("/", (_req, res) => res.redirect("/docs"));
  app.get("/health", async (_req, res) => {
    await db.query("SELECT 1");
    res.json({ status: "ok" });
  });
  app.get("/openapi.json", (_req, res) => res.json(openapi));
  app.get("/docs", (_req, res) => res.type("html").send(docsPage));

  const orders = express.Router();
  // Limiter first, so guessing API keys is throttled too.
  orders.use(rateLimit(config.rateLimit ?? 30, config.rateWindowMs ?? 60_000));
  // Reads are protected as well: orders hold customer names and emails.
  orders.use(requireApiKey(config.apiKey));
  orders.use(express.json({ limit: "100kb" }));

  orders.post("/", async (req, res) => {
    const key = req.get("idempotency-key");
    if (key !== undefined && (key.length < 1 || key.length > 200))
      throw new HttpError(400, "validation_error", "Idempotency-Key must be 1 to 200 characters");
    const { order, replayed } = await service.create(createOrderSchema.parse(req.body), key);
    if (replayed) res.set("Idempotent-Replayed", "true");
    res.status(replayed ? 200 : 201).location(`/orders/${order.id}`).json(order);
  });

  orders.get("/", async (req, res) => {
    const { limit, offset, status } = listQuery.parse(req.query);
    res.json({ data: await service.list(limit, offset, status), limit, offset });
  });

  orders.get("/:id", async (req, res) => {
    res.json(await service.get(orderId(req.params.id)));
  });

  orders.patch("/:id", async (req, res) => {
    res.json(await service.update(orderId(req.params.id), updateOrderSchema.parse(req.body)));
  });

  orders.post("/:id/cancel", async (req, res) => {
    res.json(await service.cancel(orderId(req.params.id)));
  });

  app.use("/orders", orders);
  app.use(() => {
    throw new HttpError(404, "not_found", "No such route");
  });
  app.use(errorHandler);
  return app;
}
