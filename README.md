# Order Management API

A small REST API for creating, reading, updating and cancelling orders. Node.js, TypeScript, Express 5, Zod, PostgreSQL.

**Part 2 (webhook system design):** [docs/system-design.md](docs/system-design.md)

**Live:** https://ctc-order-api-z7xt.onrender.com/docs (free tier, the first request after idle takes about a minute)

## Layout

```
src/
  routes/        URL to controller mapping and middleware order
  controllers/   HTTP in and out
  services/      business rules and transactions
  repositories/  SQL
  domain/        pure order rules
  dto/           request and response shapes (Zod)
  middleware/    API key, rate limit, error handler
  db/            Postgres and in-memory drivers, schema
  docs/          Swagger document
  config/        environment variables
```

## Run it locally

```bash
npm install
API_KEY=dev-key npm run dev        # PowerShell: $env:API_KEY="dev-key"; npm run dev
```

Open http://localhost:3000/docs. With no `DATABASE_URL` the app uses PGlite (Postgres running in-process, in memory), so there is nothing to install. Set `DATABASE_URL` to use a real Postgres; tables are created on start.

```bash
npm test            # unit and HTTP tests
npm run typecheck
npm run build && npm start
```

| Variable | Default | Purpose |
|---|---|---|
| `API_KEY` | required | Sent by clients in the `x-api-key` header |
| `DATABASE_URL` | in-memory | Required when `NODE_ENV=production` |
| `PORT` | 3000 | |
| `RATE_LIMIT` | 30 | Write requests per minute per IP |

## Endpoints

| Method and path | Does |
|---|---|
| `POST /orders` | Create (optional `Idempotency-Key` header) |
| `GET /orders` | List, with `status`, `limit`, `offset` |
| `GET /orders/:id` | Read one |
| `PATCH /orders/:id` | Change customer or items while pending, or move to `paid` / `shipped` |
| `POST /orders/:id/cancel` | Cancel |
| `GET /health` | Process and database check (no key) |

Status moves: `pending → paid → shipped`, and `pending` or `paid` → `cancelled`.

Errors always look like `{ "error": { "code", "message", "details" } }`.

## Design choices

- **Money is an integer in paise.** Floats cannot represent amounts exactly. The server computes the total and rejects a client-supplied one.
- **DTOs are Zod schemas** ([src/dto](src/dto/order.dto.ts)). One definition gives runtime validation, the TypeScript type and the Swagger schema at `/docs`.
- **State rules are a pure function** ([src/domain](src/domain/order.rules.ts)), so they are tested without HTTP or a database.
- **Writes are transactions and lock the order row** (`SELECT ... FOR UPDATE`), so two updates to one order cannot overwrite each other.
- **Idempotency** stores the key, a hash of the body and the order id in the same transaction as the order. The key's primary key is the lock: a concurrent duplicate waits, then gets the first order back with `200` and `Idempotent-Replayed: true`. The same key with a different body is a `422`. Keys expire after 30 days and are purged daily.
- **Reads need the key too.** The brief requires it for writes; orders contain names and emails, so leaving reads open seemed wrong.
- **Cancel is its own endpoint and is safe to repeat**, so a client can retry after a timeout.
- **Rate limiting** is a fixed window per IP on writes, applied before authentication so that key guessing is slowed too.
- **Plain SQL, no ORM.** Three tables; the queries are short and visible.

## Trade-offs made under time pressure

- One shared API key: no users, roles or per-customer ownership. I would move to JWT with scopes.
- The client address comes from `CF-Connecting-IP`, which is only trustworthy behind Cloudflare (as on Render). The rate limiter lives in memory: it resets on restart and each instance counts separately. With more than one instance it belongs in Redis. A fixed window also allows a short burst across the boundary.
- The schema is created on start. A real service needs versioned migrations.
- Offset pagination is fine here; cursor pagination is better for large tables.
- Items reference a product by name, with a price sent by the client. A real shop would look the price up from a product catalogue.
- Tests run on PGlite rather than a separate Postgres server.

## Checking a deployment

```bash
BASE_URL=https://... API_KEY=... node scripts/make-postman.mjs   # calls every endpoint, writes docs/postman_collection.json
BASE_URL=https://... API_KEY=... node scripts/load-test.mjs      # burst of writes, shows 429s
```
