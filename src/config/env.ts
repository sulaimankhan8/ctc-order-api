export interface Config {
  apiKey: string;
  rateLimit?: number;
  rateWindowMs?: number;
}

export function loadEnv(env: NodeJS.ProcessEnv = process.env) {
  const { API_KEY, DATABASE_URL, PORT = "3000", RATE_LIMIT = "30", NODE_ENV } = env;
  if (!API_KEY) throw new Error("Set API_KEY (any long random string)");
  if (NODE_ENV === "production" && !DATABASE_URL) throw new Error("Set DATABASE_URL in production");
  return { apiKey: API_KEY, databaseUrl: DATABASE_URL, port: Number(PORT), rateLimit: Number(RATE_LIMIT) };
}
