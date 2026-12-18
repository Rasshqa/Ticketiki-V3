import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type AppDb = NodePgDatabase<typeof schema>;

declare global {
  var __ticketikiPgPool: Pool | undefined;
}

function getPool(): Pool {
  if (!globalThis.__ticketikiPgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not configured.");
    }
    globalThis.__ticketikiPgPool = new Pool({
      connectionString,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalThis.__ticketikiPgPool;
}

export const db: AppDb = drizzle(getPool(), { schema });
export { getPool };
