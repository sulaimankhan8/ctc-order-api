import { createApp } from "./app.js";
import { openDb } from "./db.js";

const { API_KEY, DATABASE_URL, PORT = "3000", RATE_LIMIT = "30", NODE_ENV } = process.env;

if (!API_KEY) throw new Error("Set API_KEY (any long random string)");
// Refuse to run a deployment on the in-memory database: orders would vanish on restart.
if (NODE_ENV === "production" && !DATABASE_URL) throw new Error("Set DATABASE_URL in production");

const db = await openDb(DATABASE_URL);
const server = createApp(db, { apiKey: API_KEY, rateLimit: Number(RATE_LIMIT) }).listen(Number(PORT), () =>
  console.log(`listening on :${PORT} (${DATABASE_URL ? "postgres" : "in-memory database"})`),
);

// Finish in-flight requests before the host kills the process during a redeploy.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => server.close(() => void db.close().then(() => process.exit(0))));
}
