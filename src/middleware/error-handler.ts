import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../errors/http.error.js";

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
  if (err.type === "entity.parse.failed") return send(400, "invalid_json", "Body is not valid JSON");
  if (err.type === "entity.too.large") return send(413, "too_large", "Body is too large");

  console.error(err);
  return send(500, "internal_error", "Something went wrong");
};
