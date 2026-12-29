// Sentry MUST be the very first import so its instrumentation hooks load before
// any other module is required. Do not move this below other imports.
// We import via the local wrapper which tolerates @sentry/node not being installed —
// the wrapper falls back to a noop shim in sandboxes that block npm install.
import { Sentry } from "./sentry";

import { type Server } from "node:http";

import express, {
  type Express,
  type Request,
  Response,
  NextFunction,
} from "express";

import { registerRoutes } from "./routes";
import { previewGate } from "./previewGate";

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

export const app = express();

// Family-only preview gate. No-op unless PREVIEW_GATE_PASSWORD is set.
// Registered before everything else so pages, assets and API are all covered.
app.use(previewGate);

declare module 'http' {
  interface IncomingMessage {
    rawBody: unknown
  }
}
app.use(express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: false }));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

export default async function runApp(
  setup: (app: Express, server: Server) => Promise<void>,
) {
  const server = await registerRoutes(app);

  // Sentry's Express error handler must be registered after all controllers
  // but before any other error-handling middleware. Wrapper is a no-op when
  // @sentry/node isn't installed.
  Sentry.setupExpressErrorHandler?.(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly run the final setup after setting up all the other routes so
  // the catch-all route doesn't interfere with the other routes
  await setup(app, server);

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
    // `reusePort` (SO_REUSEPORT, for load-balancing across cluster workers) isn't
    // supported on Windows sockets -- ENOTSUP. This is a single-process monolith
    // (ARCHITECTURE.md S2.1), never clustered, so it was never doing anything here
    // except blocking `npm run dev` from starting at all outside Replit/Linux.
    // Found running the Elijah e2e spec locally (BUILD-PLAN.md Slice 1).
  }, () => {
    log(`serving on port ${port}`);
  });
}
