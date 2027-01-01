import express from "express";
import type { Db } from "../db/index.js";

export function healthRouter(db: Db) {
  const router = express.Router();
  router.get("/", async (_req, res) => {
    await db.query("SELECT 1");
    res.json({ status: "ok" });
  });
  return router;
}
