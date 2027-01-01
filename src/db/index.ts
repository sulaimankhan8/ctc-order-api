import { embedded } from "./embedded.js";
import { postgres } from "./postgres.js";
import { SCHEMA } from "./schema.js";
import type { Db } from "./types.js";

export type { Db, Queryable } from "./types.js";

export async function openDb(url?: string): Promise<Db> {
  const db = url ? postgres(url) : embedded();
  await db.exec(SCHEMA);
  return db;
}
