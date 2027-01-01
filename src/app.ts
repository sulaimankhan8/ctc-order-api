import express from "express";
import type { Config } from "./config/env.js";
import type { Db } from "./db/index.js";
import { HttpError } from "./errors/http.error.js";
import { errorHandler } from "./middleware/error-handler.js";
import { docsRouter } from "./routes/docs.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { ordersRouter } from "./routes/orders.routes.js";

export function createApp(db: Db, config: Config) {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(docsRouter());
  app.use("/health", healthRouter(db));
  app.use("/orders", ordersRouter(db, config));
  app.use(() => {
    throw new HttpError(404, "not_found", "No such route");
  });
  app.use(errorHandler);
  return app;
}
