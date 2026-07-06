import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import net from "node:net";
import { execFileSync } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";

/**
 * One real local Postgres instance (embedded-postgres, not a mock/in-memory
 * shim) is started for the whole test run and shared across every test file.
 * This is what makes the readiness gate's "real DB round-trip" claim true
 * without Neon credentials — see server/db.ts's DB_DRIVER=node-postgres seam.
 */

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      if (address && typeof address === "object") {
        const port = address.port;
        srv.close(() => resolve(port));
      } else {
        srv.close();
        reject(new Error("could not determine free port"));
      }
    });
  });
}

export default async function setup() {
  const dataDir = path.join(os.tmpdir(), `neulearn-vitest-pg-${randomUUID()}`);
  const port = await findFreePort();
  const databaseUrl = `postgres://neulearn_test:neulearn_test@127.0.0.1:${port}/neulearn_test`;

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "neulearn_test",
    password: "neulearn_test",
    port,
    persistent: false,
  });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase("neulearn_test");

  process.env.DATABASE_URL = databaseUrl;
  process.env.DB_DRIVER = "node-postgres";
  process.env.NODE_ENV = "test";
  process.env.SESSION_SECRET = "test-session-secret";
  process.env.OPENAI_API_KEY = "test-openai-key-not-real";
  process.env.AI_INTEGRATIONS_OPENAI_API_KEY = "test-openai-key-not-real";
  process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = "";
  process.env.COMMUNITY_ENABLED ??= "false";
  process.env.AI_TUTOR_FREETEXT ??= "false";

  // Push the current Drizzle schema onto the fresh DB — same schema.ts the
  // app runs against, no separate test schema to drift out of sync. Invoked
  // via drizzle-kit's own JS entrypoint (not the npx.cmd shim) — spawnSync of
  // .cmd shims is unreliable cross-platform (EINVAL on Windows without shell:true).
  const repoRoot = path.resolve(import.meta.dirname, "../..");
  const drizzleKitBin = path.join(repoRoot, "node_modules", "drizzle-kit", "bin.cjs");
  execFileSync(
    process.execPath,
    [drizzleKitBin, "push", "--force"],
    { stdio: "inherit", cwd: repoRoot, env: { ...process.env, DATABASE_URL: databaseUrl } },
  );

  return async function teardown() {
    await pg.stop();
    await fs.rm(dataDir, { recursive: true, force: true });
  };
}
