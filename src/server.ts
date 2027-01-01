import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { openDb } from "./db/index.js";
import { purgeExpiredKeys } from "./repositories/idempotency.repository.js";

const env = loadEnv();
const db = await openDb(env.databaseUrl);
const server = createApp(db, env).listen(env.port, () =>
  console.log(`listening on :${env.port} (${env.databaseUrl ? "postgres" : "in-memory database"})`),
);

const purge = () => purgeExpiredKeys(db).catch((err) => console.error("could not purge idempotency keys", err));
void purge();
setInterval(purge, 24 * 60 * 60 * 1000).unref();

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => server.close(() => void db.close().then(() => process.exit(0))));
}
