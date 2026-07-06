import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import pg from "pg";
import ws from "ws";
import * as schema from "@shared/schema";

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// Neon's serverless driver only speaks Neon's own WebSocket proxy protocol —
// it cannot be pointed at a plain local Postgres. The test harness runs a
// real local Postgres (embedded-postgres, see tests/setup) via DB_DRIVER=node-postgres
// so the readiness gate and characterization tests exercise a genuine DB
// round-trip without Neon credentials. Prod/dev are unaffected (unset -> neon-serverless).
const useLocalDriver = process.env.DB_DRIVER === "node-postgres";

function connectLocal() {
  const localPool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  return { pool: localPool, db: drizzlePg(localPool, { schema }) };
}

function connectNeon() {
  neonConfig.webSocketConstructor = ws;
  const neonPool = new NeonPool({ connectionString: process.env.DATABASE_URL });
  return { pool: neonPool, db: drizzleNeon(neonPool, { schema }) };
}

const connection = useLocalDriver ? connectLocal() : connectNeon();

// Cast to pg.Pool: NeonPool is structurally compatible (same query/connect surface
// connect-pg-simple relies on) — this just restores the single-type export consumers
// (routes.ts's session store) already assumed before this file had two drivers.
export const pool = connection.pool as pg.Pool;
export const db = connection.db;
