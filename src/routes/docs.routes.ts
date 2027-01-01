import express from "express";
import swaggerUi from "swagger-ui-express";
import { openapi } from "../docs/openapi.js";

export function docsRouter() {
  const router = express.Router();
  router.get("/", (_req, res) => res.redirect("/docs"));
  router.get("/openapi.json", (_req, res) => res.json(openapi));
  router.use(
    "/docs",
    swaggerUi.serve,
    swaggerUi.setup(openapi, { customSiteTitle: "Order API docs", swaggerOptions: { persistAuthorization: true } }),
  );
  return router;
}
