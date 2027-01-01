const order = {
  customer: { name: "Asha Rao", email: "asha@example.com" },
  items: [{ product: "Linen kurta", quantity: 2, price: 149900 }],
};

const body = (example: unknown) => ({
  required: true,
  content: { "application/json": { schema: { type: "object" }, example } },
});

const idParam = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };

const responses = (codes: Record<number, string>) =>
  Object.fromEntries(Object.entries(codes).map(([code, description]) => [code, { description }]));

export const openapi = {
  openapi: "3.0.3",
  info: {
    title: "Order Management API",
    version: "1.0.0",
    description: "Prices and totals are integers in paise. Click Authorize and enter the API key.",
  },
  components: { securitySchemes: { apiKey: { type: "apiKey", in: "header", name: "x-api-key" } } },
  security: [{ apiKey: [] }],
  paths: {
    "/health": { get: { summary: "Liveness and database check", security: [], responses: responses({ 200: "OK" }) } },
    "/orders": {
      get: {
        summary: "List orders, newest first",
        parameters: [
          { name: "status", in: "query", schema: { type: "string", enum: ["pending", "paid", "shipped", "cancelled"] } },
          { name: "limit", in: "query", schema: { type: "integer", default: 20, maximum: 100 } },
          { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
        ],
        responses: responses({ 200: "Page of orders", 401: "Bad API key" }),
      },
      post: {
        summary: "Create an order",
        parameters: [{ name: "Idempotency-Key", in: "header", schema: { type: "string" } }],
        requestBody: body(order),
        responses: responses({
          201: "Created",
          200: "Same key and body seen before: the original order",
          400: "Validation error",
          401: "Bad API key",
          422: "Key reused with a different body",
          429: "Rate limited",
        }),
      },
    },
    "/orders/{id}": {
      get: { summary: "Read one order", parameters: [idParam], responses: responses({ 200: "Order", 404: "Not found" }) },
      patch: {
        summary: "Update customer or items (pending only), or move to paid or shipped",
        parameters: [idParam],
        requestBody: body({ status: "paid" }),
        responses: responses({ 200: "Updated", 400: "Validation error", 404: "Not found", 409: "Not allowed in this state" }),
      },
    },
    "/orders/{id}/cancel": {
      post: {
        summary: "Cancel an order (safe to repeat)",
        parameters: [idParam],
        responses: responses({ 200: "Cancelled", 404: "Not found", 409: "Already shipped" }),
      },
    },
  },
};

export const docsPage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Order API docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css">
</head>
<body>
  <div id="ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>SwaggerUIBundle({ url: "/openapi.json", dom_id: "#ui" })</script>
</body>
</html>`;
