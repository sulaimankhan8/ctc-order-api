import { PGlite } from "@electric-sql/pglite";
import type { Db } from "./types.js";

export function embedded(): Db {
  const lite = new PGlite();
  return {
    query: (sql, params) => lite.query(sql, params as any[]) as any,
    async exec(sql) {
      await lite.exec(sql);
    },
    transaction: (fn) =>
      lite.transaction((tx) => fn({ query: (s, p) => tx.query(s, p as any[]) as any })) as any,
    close: () => lite.close(),
  };
}
