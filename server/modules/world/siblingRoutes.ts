import { recordKidActivity } from "../../sessionTracker";
import { Router } from "express";
import { z } from "zod";
import { storage } from "../../storage";
import { requireAuth } from "../../core/auth/requireAuth";
import { canReachChild } from "../../core/auth/childAccess";
import { PlayError, type Actor } from "../../playEngine";
import { siblingEngine } from "../../siblingEngine";
import { SIBLING_KINDS, cheerSchema } from "@shared/sibling";

// Sibling challenges, same family only. A child reaches only challenges they are in; a
// parent sees and switches only pairs of their own children.
export const siblingRouter = Router();

type Handler = (req: any, res: any) => Promise<unknown>;

const handle = (label: string, fn: Handler): Handler => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
    if (error instanceof PlayError) return res.status(error.status).json({ error: error.message });
    console.error(`[siblings] ${label} failed:`, error);
    res.status(500).json({ error: error.message });
  }
};

const actorOf = (req: any): Actor => (req.session.userId ? "parent" : "child");

const forChild = (label: string, fn: (req: any, res: any, childId: string) => Promise<unknown>) =>
  handle(label, async (req, res) => {
    const { childId } = req.params;
    if (!(await canReachChild(req, childId))) return res.status(403).json({ error: "Access denied" });
    return fn(req, res, childId);
  });

const parentOnly = (req: any, res: any): string | null => {
  const parentId = req.session.userId;
  if (!parentId || req.session.role !== "PARENT") {
    res.status(403).json({ error: "Parent access only" });
    return null;
  }
  return parentId;
};

siblingRouter.get("/api/siblings/:childId", requireAuth, forChild("home", async (_req, res, childId) => {
  res.json(await siblingEngine.home(childId));
}));

const startSchema = z.object({ siblingId: z.string().min(1).max(100), kind: z.enum(SIBLING_KINDS) }).strict();

siblingRouter.post("/api/siblings/:childId/challenges", requireAuth, forChild("start", async (req, res, childId) => {
  const { siblingId, kind } = startSchema.parse(req.body);
  const started = await siblingEngine.start(childId, siblingId, kind, actorOf(req));
  await recordKidActivity(childId, actorOf(req));
  res.json(started);
}));

siblingRouter.post("/api/siblings/:childId/challenges/:id/play", requireAuth, forChild("play", async (req, res, childId) => {
  const played = await siblingEngine.play(childId, req.params.id, actorOf(req));
  await recordKidActivity(childId, actorOf(req));
  res.json(played);
}));

const finishSchema = z.object({
  answers: z.array(z.object({ questionId: z.string().min(1).max(100), answer: z.string().max(500) }).strict()).min(1).max(50),
}).strict();

siblingRouter.post("/api/siblings/:childId/challenges/:id/finish", requireAuth, forChild("finish", async (req, res, childId) => {
  const { answers } = finishSchema.parse(req.body);
  const finished = await siblingEngine.finish(childId, req.params.id, answers, actorOf(req));
  await recordKidActivity(childId, actorOf(req));
  res.json(finished);
}));

siblingRouter.get("/api/siblings/:childId/challenges/:id", requireAuth, forChild("result", async (req, res, childId) => {
  res.json(await siblingEngine.result(childId, req.params.id));
}));

// Strict: only a preset cheer id, never text.
const cheerBody = z.object({ cheer: cheerSchema }).strict();

siblingRouter.post("/api/siblings/:childId/challenges/:id/cheer", requireAuth, forChild("cheer", async (req, res, childId) => {
  const { cheer } = cheerBody.parse(req.body);
  res.json(await siblingEngine.cheer(childId, req.params.id, cheer, actorOf(req)));
}));

siblingRouter.get("/api/parent/sibling-challenges", requireAuth, handle("parent view", async (req, res) => {
  const parentId = parentOnly(req, res);
  if (!parentId) return;
  res.json(await siblingEngine.parentView(parentId));
}));

const pairSchema = z.object({ childAId: z.string().min(1), childBId: z.string().min(1), enabled: z.boolean() }).strict();

siblingRouter.patch("/api/parent/sibling-challenges/pair", requireAuth, handle("pair switch", async (req, res) => {
  const parentId = parentOnly(req, res);
  if (!parentId) return;
  const { childAId, childBId, enabled } = pairSchema.parse(req.body);
  res.json(await siblingEngine.setPair(parentId, childAId, childBId, enabled));
}));

void storage;
