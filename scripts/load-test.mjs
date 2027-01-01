// Sends a burst of writes to show the rate limiter working.
// Usage: BASE_URL=https://your-app.example API_KEY=... node scripts/load-test.mjs
const { BASE_URL = "http://localhost:3000", API_KEY, TOTAL = "60", CONCURRENCY = "10" } = process.env;
if (!API_KEY) throw new Error("Set API_KEY");

// An invalid body on purpose: it counts against the limit but creates no orders.
const send = () =>
  fetch(`${BASE_URL}/orders`, {
    method: "POST",
    headers: { "x-api-key": API_KEY, "content-type": "application/json" },
    body: "{}",
  });

const counts = {};
let next = 0;
let retryAfter;
const started = Date.now();
await Promise.all(
  Array.from({ length: Number(CONCURRENCY) }, async () => {
    while (next < Number(TOTAL)) {
      next++;
      const res = await send();
      counts[res.status] = (counts[res.status] ?? 0) + 1;
      if (res.status === 429) retryAfter ??= res.headers.get("retry-after");
      await res.arrayBuffer();
    }
  }),
);

console.log(`${TOTAL} POST /orders requests to ${BASE_URL} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
for (const [status, n] of Object.entries(counts)) console.log(`  HTTP ${status}: ${n}`);
if (retryAfter) console.log(`  first 429 said Retry-After: ${retryAfter}s`);
