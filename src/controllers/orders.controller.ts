import type { Request, Response } from "express";
import { z } from "zod";
import { CreateOrderDto, ListOrdersQueryDto, UpdateOrderDto } from "../dto/order.dto.js";
import { HttpError } from "../errors/http.error.js";
import type { OrderService } from "../services/orders.service.js";

const orderId = (raw: unknown) => {
  const id = z.uuid().safeParse(raw);
  if (!id.success) throw new HttpError(404, "not_found", "Order not found");
  return id.data;
};

const idempotencyKey = (req: Request) => {
  const key = req.get("idempotency-key");
  if (key !== undefined && (key.length < 1 || key.length > 200))
    throw new HttpError(400, "validation_error", "Idempotency-Key must be 1 to 200 characters");
  return key;
};

export function ordersController(service: OrderService) {
  return {
    async create(req: Request, res: Response) {
      const key = idempotencyKey(req);
      const { order, replayed } = await service.create(CreateOrderDto.parse(req.body), key);
      if (replayed) res.set("Idempotent-Replayed", "true");
      res.status(replayed ? 200 : 201).location(`/orders/${order.id}`).json(order);
    },

    async list(req: Request, res: Response) {
      const { limit, offset, status } = ListOrdersQueryDto.parse(req.query);
      res.json({ data: await service.list(limit, offset, status), limit, offset });
    },

    async get(req: Request, res: Response) {
      res.json(await service.get(orderId(req.params.id)));
    },

    async update(req: Request, res: Response) {
      res.json(await service.update(orderId(req.params.id), UpdateOrderDto.parse(req.body)));
    },

    async cancel(req: Request, res: Response) {
      res.json(await service.cancel(orderId(req.params.id)));
    },
  };
}
