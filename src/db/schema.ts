export const SCHEMA = `
CREATE TABLE IF NOT EXISTS orders (
  id             uuid PRIMARY KEY,
  customer_name  text NOT NULL,
  customer_email text NOT NULL,
  status         text NOT NULL CHECK (status IN ('pending','paid','shipped','cancelled')),
  total          bigint NOT NULL CHECK (total >= 0),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders (created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position int  NOT NULL,
  product  text NOT NULL,
  quantity int  NOT NULL CHECK (quantity > 0),
  price    bigint NOT NULL CHECK (price >= 0),
  PRIMARY KEY (order_id, position)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key          text PRIMARY KEY,
  request_hash text NOT NULL,
  order_id     uuid REFERENCES orders(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now()
);
`;
