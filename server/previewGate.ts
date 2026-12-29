// Family-only preview gate (HTTP Basic Auth) for the private Render preview.
//
// Active only when PREVIEW_GATE_PASSWORD is set. When it is set, EVERY request
// (pages, static assets, and /api routes) must carry matching Basic credentials,
// otherwise the server answers 401 with a browser login prompt.
// If PREVIEW_GATE_PASSWORD is set but empty-ish or the username is missing in a
// broken way, the gate fails closed.
import { timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction, RequestHandler } from "express";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    // Compare against itself so the timing does not reveal the length.
    timingSafeEqual(ab, ab);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

export function previewGateEnabled(): boolean {
  return typeof process.env.PREVIEW_GATE_PASSWORD === "string" && process.env.PREVIEW_GATE_PASSWORD.length > 0;
}

export const previewGate: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  if (!previewGateEnabled()) return next();

  const expectedUser = process.env.PREVIEW_GATE_USER || "family";
  const expectedPass = process.env.PREVIEW_GATE_PASSWORD as string;

  const deny = () => {
    res.setHeader("WWW-Authenticate", 'Basic realm="NeuLearn family preview", charset="UTF-8"');
    res.setHeader("Cache-Control", "no-store");
    res.status(401).send("This NeuLearn preview is private to the family.");
  };

  const header = req.headers.authorization;
  if (!header || !header.startsWith("Basic ")) return deny();

  let decoded = "";
  try {
    decoded = Buffer.from(header.slice(6).trim(), "base64").toString("utf8");
  } catch {
    return deny();
  }
  const sep = decoded.indexOf(":");
  if (sep < 0) return deny();
  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);

  const okUser = safeEqual(user, expectedUser);
  const okPass = safeEqual(pass, expectedPass);
  if (okUser && okPass) return next();
  return deny();
};
