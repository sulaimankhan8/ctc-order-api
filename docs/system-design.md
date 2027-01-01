# Part 2: reliable Shopify webhook processing

![Architecture](architecture.svg)

The one rule: **receiving an event and processing it are separate steps.** The receiver only checks, stores and answers. Everything slow or fallible happens later, in a worker that can be retried.

## 1. Receiving and storing

`POST /webhooks/shopify`

1. Verify `X-Shopify-Hmac-Sha256` against the **raw** request body. Reject with 401 if it does not match.
2. Insert the event into a `webhook_events` table: event id, topic, shop, payload, status `pending`, attempts, `next_attempt_at`.
3. Answer `200` only after the insert has committed. Shopify gives a delivery a few seconds (5 at the time of writing) and retries failures, so no business logic runs here.

If the insert fails, answer 5xx and let Shopify retry.

**Why Postgres as the queue, not Kafka, SQS or Redis:** at the volume of a single store it is enough, it is durable, the dedupe constraint and the queue are the same table, and there is one thing fewer to run. If throughput or the number of consumers grows, the receiver can publish to SQS or a similar broker with no change to Shopify's side.

## 2. Retries

Workers claim work with `SELECT ... FOR UPDATE SKIP LOCKED`, so several can run without taking the same row. A claim marks the row `processing` with a lease time.

- Success: `done`.
- Temporary failure (timeout, 5xx, 429): back to `pending`, `next_attempt_at = now + min(30s × 2^attempts, 1h)` plus random jitter, so a recovering service is not hit by everything at once. `Retry-After` is respected.
- Permanent failure (bad data, 4xx) or 10 attempts: `dead`. A person looks at it, fixes the cause and re-queues it with one update.
- Worker crashes mid-event: the lease expires and a sweeper returns the row to `pending`.

A downstream outage therefore only delays events. Nothing is lost and nothing needs Shopify to send it again. A circuit breaker can pause calls to a service that is clearly down.

## 3. Not processing twice

Delivery is at least once, so duplicates are normal.

- **On receipt:** a unique constraint on the event id (`X-Shopify-Event-Id`, which stays the same across retries of an event) with `ON CONFLICT DO NOTHING`. A duplicate gets `200` and is ignored.
- **On processing:** handlers are idempotent, because a worker can crash after calling a service but before marking the row `done`. Database writes are upserts in the same transaction as the status change; calls to other services send the event id as an idempotency key.
- **Out of order:** `products/update` events can arrive late. Apply one only if its `updated_at` is newer than what is stored.

Webhooks can still be missed, so a scheduled job compares recent orders through the Shopify Admin API and inserts anything absent.

## 4. What to monitor

| Signal | Why it matters | Alert when |
|---|---|---|
| Age of the oldest pending event | The best single sign that processing has stalled | over 5 minutes |
| Number of `dead` events | Something needs a person | above 0 |
| Retry rate per downstream | A dependency is degrading | over 10% for 10 minutes |
| Receiver error rate and p95 latency | Shopify is about to see failures and may remove the subscription | any 5xx burst, or p95 over 1s |
| HMAC failures | Wrong secret or someone probing | a sudden rise |
| Events received per hour | Silence can mean a broken subscription | zero during business hours |
| Gaps found by reconciliation | Webhooks are being lost | above 0 |

Each log line carries the event id, so one event can be followed from receipt to completion.
