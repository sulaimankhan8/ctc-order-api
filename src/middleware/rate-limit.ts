import type { RequestHandler } from "express";
import { HttpError } from "../errors/http.error.js";

export function rateLimit(limit: number, windowMs: number, now: () => number = Date.now): RequestHandler {
  const windows = new Map<string, { count: number; resetAt: number }>();
  let sweepAt = 0;
  return (req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD") return next();
    const t = now();
    if (t >= sweepAt) {
      for (const [k, w] of windows) if (t >= w.resetAt) windows.delete(k);
      sweepAt = t + windowMs;
    }
    const key = req.get("cf-connecting-ip") ?? req.ip ?? "unknown";
    let w = windows.get(key);
    if (!w || t >= w.resetAt) windows.set(key, (w = { count: 0, resetAt: t + windowMs }));
    w.count++;
    res.set("RateLimit-Limit", String(limit));
    res.set("RateLimit-Remaining", String(Math.max(0, limit - w.count)));
    if (w.count > limit) {
      res.set("Retry-After", String(Math.ceil((w.resetAt - t) / 1000)));
      throw new HttpError(429, "rate_limited", "Too many write requests, try again shortly");
    }
    next();
  };
}
