import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { openDb } from "./db/index.js";

const env = loadEnv();
const db = await openDb(env.databaseUrl);
const server = createApp(db, env).listen(env.port, () =>
  console.log(`listening on :${env.port} (${env.databaseUrl ? "postgres" : "in-memory database"})`),
);

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => server.close(() => void db.close().then(() => process.exit(0))));
}
