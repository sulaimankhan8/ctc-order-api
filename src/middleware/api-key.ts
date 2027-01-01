import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { HttpError } from "../errors/http.error.js";

const digest = (s: string) => createHash("sha256").update(s).digest();

export function requireApiKey(apiKey: string): RequestHandler {
  const expected = digest(apiKey);
  return (req, _res, next) => {
    if (!timingSafeEqual(digest(req.get("x-api-key") ?? ""), expected))
      throw new HttpError(401, "unauthorized", "Missing or wrong x-api-key header");
    next();
  };
}
