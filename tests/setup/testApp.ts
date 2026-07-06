import { app } from "../../server/app";
import { registerRoutes } from "../../server/routes";

// registerRoutes attaches session middleware + every route to the shared
// `app` singleton; calling it twice on the same app double-registers
// middleware, so memoize per test-file module instance (vitest isolates
// modules per file, so this is a once-per-file guard, not a global one).
let ready: Promise<void> | null = null;

export async function getTestApp() {
  if (!ready) {
    ready = registerRoutes(app).then(() => undefined);
  }
  await ready;
  return app;
}
