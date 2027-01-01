import { createHash, timingSafeEqual } from "node:crypto";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "./domain.js";

const digest = (s: string) => createHash("sha256").update(s).digest();

export function requireApiKey(apiKey: string): RequestHandler {
  const expected = digest(apiKey);
  return (req, _res, next) => {
    // Comparing hashes in constant time avoids leaking the key through response timing.
    if (!timingSafeEqual(digest(req.get("x-api-key") ?? ""), expected))
      throw new HttpError(401, "unauthorized", "Missing or wrong x-api-key header");
    next();
  };
}

/** Fixed-window limiter per client IP, applied to writes only. Kept in memory: see README. */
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
    const key = req.ip ?? "unknown";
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

/** Every error leaves the API in the same shape: { error: { code, message, details? } } */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const send = (status: number, code: string, message: string, details?: unknown) =>
    res.status(status).json({ error: { code, message, details } });

  if (err instanceof ZodError)
    return send(
      400,
      "validation_error",
      "Request is invalid",
      err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    );
  if (err instanceof HttpError) return send(err.status, err.code, err.message, err.details);
  // Errors raised by express.json()
  if (err.type === "entity.parse.failed") return send(400, "invalid_json", "Body is not valid JSON");
  if (err.type === "entity.too.large") return send(413, "too_large", "Body is too large");

  console.error(err);
  return send(500, "internal_error", "Something went wrong");
};
