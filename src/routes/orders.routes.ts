import express from "express";
import { ordersController } from "../controllers/orders.controller.js";
import type { Config } from "../config/env.js";
import type { Db } from "../db/index.js";
import { requireApiKey } from "../middleware/api-key.js";
import { rateLimit } from "../middleware/rate-limit.js";
import { orderService } from "../services/orders.service.js";

export function ordersRouter(db: Db, config: Config) {
  const controller = ordersController(orderService(db));
  const router = express.Router();

  router.use(rateLimit(config.rateLimit ?? 30, config.rateWindowMs ?? 60_000));
  router.use(requireApiKey(config.apiKey));
  router.use(express.json({ limit: "100kb" }));

  router.post("/", controller.create);
  router.get("/", controller.list);
  router.get("/:id", controller.get);
  router.patch("/:id", controller.update);
  router.post("/:id/cancel", controller.cancel);

  return router;
}
