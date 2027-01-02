import { recordKidActivity } from "../../sessionTracker";
import { Router } from "express";
import { z } from "zod";
import { storage } from "../../storage";
import { requireAuth } from "../../core/auth/requireAuth";
import { canReachChild } from "../../core/auth/childAccess";
import { worldEngine } from "../../worldEngine";
import { PlayError, playEngine, type Actor } from "../../playEngine";
import { adaptationEngine } from "../../adaptationEngine";
import { quietHillForToday } from "../../devotionalService";
import { PLACE_SUBJECTS } from "@shared/places";
import { COMPETITION_LEVELS, motivationEventSchema } from "@shared/play";

// Ari's Island: the kid world, going further in a place, treasures, beat your best, and
// the parent's play summary and competition setting. No new route skips an ownership
// check: a child only reaches their own data, a parent only their own children's.
export const worldRouter = Router();

type Handler = (req: any, res: any) => Promise<unknown>;

// Errors in one shape: bad input 400, a request the state does not allow keeps its own
// status, anything else 500.
const handle = (label: string, fn: Handler): Handler => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
    if (error instanceof PlayError) return res.status(error.status).json({ error: error.message });
    console.error(`[world] ${label} failed:`, error);
    res.status(500).json({ error: error.message });
  }
};



// A parent keeps their userId while viewing as the child, so this tells the two apart.
const actorOf = (req: any): Actor => (req.session.userId ? "parent" : "child");

const forChild = (label: string, fn: (req: any, res: any, childId: string) => Promise<unknown>) =>
  handle(label, async (req, res) => {
    const { childId } = req.params;
    if (!(await canReachChild(req, childId))) return res.status(403).json({ error: "Access denied" });
    return fn(req, res, childId);
  });

const forParent = (label: string, fn: (req: any, res: any, childId: string) => Promise<unknown>) =>
  handle(label, async (req, res) => {
    const parentId = req.session.userId;
    if (!parentId || req.session.role !== "PARENT") {
      return res.status(403).json({ error: "Parent access only" });
    }
    const { childId } = req.params;
    const child = await storage.getChildById(childId);
    if (!child || child.parentId !== parentId) return res.status(403).json({ error: "Not your child" });
    return fn(req, res, childId);
  });

// Let the motivation read catch up. Never block the child on an error here.
async function refreshMotivation(childId: string): Promise<void> {
  try {
    await adaptationEngine.recomputeMotivation(childId);
  } catch (err) {
    console.error("[world] motivation refresh failed:", err);
  }
}

worldRouter.get("/api/world/:childId", requireAuth, forChild("world", async (_req, res, childId) => {
  res.json(await worldEngine.getWorld(childId));
}));

worldRouter.get("/api/world/:childId/quiet-hill", requireAuth, forChild("quiet hill", async (_req, res, childId) => {
  const day = await quietHillForToday(childId);
  if (!day) return res.status(404).json({ error: "Quiet Hill is off for this child" });
  res.json(day);
}));

worldRouter.post("/api/daily-queue/:queueId/areas/:subject/next", requireAuth, handle("next in place", async (req, res) => {
  const queue = await storage.getDailyQueueById(req.params.queueId);
  if (!queue) return res.status(404).json({ error: "Queue not found" });
  if (!(await canReachChild(req, queue.childId))) return res.status(403).json({ error: "Access denied" });
  const subject = z.enum(PLACE_SUBJECTS).parse(req.params.subject);
  res.json(await worldEngine.nextInPlace(queue.id, subject, actorOf(req)));
}));

const percent = z.number().min(0).max(100);
const placeTreasureSchema = z
  .object({ placed: z.boolean(), x: percent.optional(), y: percent.optional() })
  .strict()
  .refine((b) => (b.x === undefined) === (b.y === undefined), "Send x and y together");

worldRouter.post("/api/world/:childId/treasures/:id/place", requireAuth, forChild("place treasure", async (req, res, childId) => {
  const body = placeTreasureSchema.parse(req.body);
  const placed = await playEngine.placeTreasure(childId, req.params.id, body, actorOf(req));
  if (actorOf(req) === "child") await refreshMotivation(childId);
  res.json({ placed });
}));

const startChallengeSchema = z.object({ source: z.enum(["flag", "offer"]).default("flag") }).strict();

worldRouter.post("/api/world/:childId/challenge", requireAuth, forChild("start challenge", async (req, res, childId) => {
  const { source } = startChallengeSchema.parse(req.body ?? {});
  const started = await playEngine.startChallenge(childId, source, actorOf(req));
  await recordKidActivity(childId, actorOf(req));
  res.json(started);
}));

// Strict on purpose: a score sent by the client is refused, not ignored.
const finishChallengeSchema = z.object({
  answers: z.array(z.object({
    questionId: z.string().min(1).max(100),
    answer: z.string().max(500),
  }).strict()).min(1).max(50),
}).strict();

worldRouter.post("/api/world/:childId/challenge/:id/finish", requireAuth, forChild("finish challenge", async (req, res, childId) => {
  const { answers } = finishChallengeSchema.parse(req.body);
  const outcome = await playEngine.finishChallenge(childId, req.params.id, answers);
  if (actorOf(req) === "child") await refreshMotivation(childId);
  await recordKidActivity(childId, actorOf(req));
  res.json(outcome);
}));

worldRouter.post("/api/world/:childId/motivation-event", requireAuth, forChild("motivation event", async (req, res, childId) => {
  const event = motivationEventSchema.parse(req.body);
  // A parent looking around as the child must not teach us what the child loves.
  const recorded = actorOf(req) === "child" && (await playEngine.recordEvent(childId, event));
  if (recorded && event.type !== "INVITATION_SHOWN") await refreshMotivation(childId);
  res.json({ recorded, play: await playEngine.getPlay(childId) });
}));

worldRouter.get("/api/parent/children/:childId/play-summary", requireAuth, forParent("play summary", async (_req, res, childId) => {
  res.json(await worldEngine.getPlaySummary(childId));
}));

const competitionSchema = z.object({ level: z.enum(COMPETITION_LEVELS) }).strict();

worldRouter.patch("/api/parent/children/:childId/competition", requireAuth, forParent("competition", async (req, res, childId) => {
  const { level } = competitionSchema.parse(req.body);
  await storage.upsertChildAdaptationState(childId, { competitionLevel: level });
  res.json(await playEngine.getPlay(childId));
}));
