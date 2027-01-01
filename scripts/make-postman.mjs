// Runs every endpoint against a live deployment, checks the status codes, and writes
// a Postman collection that includes the real requests and responses.
// Usage: BASE_URL=https://your-app.example API_KEY=... node scripts/make-postman.mjs
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";

const { BASE_URL = "http://localhost:3000", API_KEY } = process.env;
if (!API_KEY) throw new Error("Set API_KEY");

const order = {
  customer: { name: "Asha Rao", email: "asha@example.com" },
  items: [{ product: "Linen kurta", quantity: 2, price: 149900 }],
};
const saved = [];
let failed = 0;

async function call(name, method, path, { body, headers = {}, auth = true, expect = 200 } = {}) {
  const sent = { ...headers, ...(auth && { "x-api-key": API_KEY }), ...(body && { "content-type": "application/json" }) };
  const res = await fetch(BASE_URL + path, { method, headers: sent, body: body && JSON.stringify(body) });
  const text = await res.text();
  const ok = res.status === expect;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${res.status} ${method} ${path}  ${name}`);

  // The real key is never written to the file.
  const request = {
    method,
    url: "{{baseUrl}}" + path,
    header: Object.entries(sent).map(([key, value]) => ({ key, value: key === "x-api-key" ? "{{apiKey}}" : value })),
    ...(body && { body: { mode: "raw", raw: JSON.stringify(body, null, 2), options: { raw: { language: "json" } } } }),
  };
  saved.push({
    name,
    request,
    response: [{ name: `${res.status}`, code: res.status, originalRequest: request, body: text, _postman_previewlanguage: "json" }],
  });
  return text ? JSON.parse(text) : null;
}

await call("Health", "GET", "/health", { auth: false });
const key = randomUUID();
const a = await call("Create order", "POST", "/orders", { body: order, headers: { "idempotency-key": key }, expect: 201 });
await call("Create again with the same key", "POST", "/orders", { body: order, headers: { "idempotency-key": key } });
await call("Read order", "GET", `/orders/${a.id}`);
await call("List pending orders", "GET", "/orders?status=pending&limit=5");
await call("Update items", "PATCH", `/orders/${a.id}`, { body: { items: [{ product: "Silk saree", quantity: 1, price: 499900 }] } });
await call("Mark paid", "PATCH", `/orders/${a.id}`, { body: { status: "paid" } });
await call("Change items after payment (refused)", "PATCH", `/orders/${a.id}`, { body: { items: order.items }, expect: 409 });
await call("Cancel order", "POST", `/orders/${a.id}/cancel`);
await call("Invalid body", "POST", "/orders", { body: { customer: order.customer, items: [] }, expect: 400 });
await call("No API key", "POST", "/orders", { body: order, auth: false, expect: 401 });

writeFileSync(
  "docs/postman_collection.json",
  JSON.stringify(
    {
      info: { name: "Order Management API", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
      variable: [
        { key: "baseUrl", value: BASE_URL },
        { key: "apiKey", value: "paste-the-key-here" },
      ],
      item: saved,
    },
    null,
    2,
  ),
);
console.log(failed ? `${failed} check(s) failed` : "all checks passed, wrote docs/postman_collection.json");
process.exit(failed ? 1 : 0);
