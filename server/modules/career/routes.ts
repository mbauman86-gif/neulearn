import { Router } from "express";
import bcrypt from "bcrypt";
import { z } from "zod";
import { storage } from "../../storage";
import { requireFlag } from "../../core/safety/flags";
import { findCareerActor, requireCareerMember, type CareerActor } from "./requireCareerMember";
import { calendarDate, jobNumber, payText } from "./rules";
import {
  awardCertification,
  CareerError,
  createPayStep,
  getCheck,
  getLadder,
  getMyEvidence,
  getOverview,
  getReviewQueue,
  getTeam,
  listPaySteps,
  recordSignoff,
  submitCheck,
  voidEvidence,
} from "./service";

// Career certification ladder for employees (Smoke Alert pilot). Dead behind
// CAREER_LADDER_ENABLED: the flag check is first, so every path under
// /api/career returns 403 when it is unset, login included.
//
// Uses requireCareerMember, not requireAuth, because requireAuth accepts
// child and parent sessions.
export const careerRouter = Router();

careerRouter.use(requireFlag("CAREER_LADDER_ENABLED", "Career ladder"));

const clientKey = z.string().min(8).max(100);
const note = z.string().trim().max(1000);

const loginBody = z.object({ email: z.string().min(1), password: z.string().min(1) });
const checkBody = z.object({ clientKey, answers: z.record(z.string()) });
const signoffBody = z.object({
  membershipId: z.string().min(1),
  competencyId: z.string().min(1),
  observedOn: calendarDate,
  jobRef: jobNumber,
  decision: z.enum(["MEETS_STANDARD", "NOT_YET"]),
  note: note.optional().transform((text) => text || undefined),
  clientKey,
}).refine((body) => body.decision !== "NOT_YET" || !!body.note, {
  message: "Add a note that says what to work on next",
  path: ["note"],
});
const voidBody = z.object({ reason: note.min(1, "Say why this is being voided") });
const awardBody = z.object({ membershipId: z.string().min(1), certificationId: z.string().min(1) });
// Strict, so an "amount" field is refused instead of silently dropped.
const payStepBody = z.object({ label: payText, conditionsNote: payText.optional() }).strict();

/** Runs a handler and turns expected refusals into plain messages. */
function handle(fn: (req: any, res: any, actor: CareerActor) => Promise<unknown>) {
  return async (req: any, res: any) => {
    try {
      await fn(req, res, req.career);
    } catch (error: any) {
      if (error instanceof CareerError) {
        return res.status(error.status).json({ error: error.message });
      }
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.issues[0]?.message ?? "Check the form and try again" });
      }
      console.error("[CAREER]", error);
      res.status(500).json({ error: "Something went wrong. Please try again" });
    }
  };
}

function sessionUser(actor: CareerActor) {
  return {
    name: actor.member.displayName,
    company: actor.company.name,
    accessRoles: actor.member.accessRoles,
  };
}

// ---- Login ----

careerRouter.post("/login", handle(async (req, res) => {
  const { email, password } = loginBody.parse(req.body);
  const user = await storage.getUserByEmail(email.trim());
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new CareerError(401, "Invalid credentials");
  }
  const actor = await findCareerActor(user.id);
  if (!actor) throw new CareerError(403, "You are not a member of a career ladder");

  // A fresh session, so a parent or child login on this device does not carry over.
  await new Promise<void>((resolve, reject) =>
    req.session.regenerate((err: any) => (err ? reject(err) : resolve())));
  req.session.careerUserId = user.id;
  await new Promise<void>((resolve, reject) =>
    req.session.save((err: any) => (err ? reject(err) : resolve())));
  res.json({ member: sessionUser(actor) });
}));

careerRouter.post("/logout", handle(async (req, res) => {
  delete req.session.careerUserId;
  res.json({ success: true });
}));

careerRouter.get("/me", requireCareerMember(), handle(async (_req, res, actor) => {
  res.json({ member: sessionUser(actor) });
}));

// ---- Employee ----

careerRouter.get("/me/ladder", requireCareerMember("EMPLOYEE"), handle(async (_req, res, actor) => {
  res.json(await getLadder(actor));
}));

careerRouter.get("/me/evidence", requireCareerMember("EMPLOYEE"), handle(async (_req, res, actor) => {
  res.json({ evidence: await getMyEvidence(actor) });
}));

careerRouter.get("/checks/:assessmentId", requireCareerMember("EMPLOYEE"), handle(async (req, res, actor) => {
  res.json({ check: await getCheck(actor, req.params.assessmentId) });
}));

careerRouter.post("/checks/:assessmentId/submit", requireCareerMember("EMPLOYEE"), handle(async (req, res, actor) => {
  const saved = await submitCheck(actor, req.params.assessmentId, checkBody.parse(req.body));
  res.status(saved.duplicate ? 200 : 201).json(saved);
}));

// ---- Manager ----

const managers = requireCareerMember("MANAGER", "APPROVER", "OWNER");

careerRouter.get("/manager/team", managers, handle(async (_req, res, actor) => {
  res.json(await getTeam(actor));
}));

careerRouter.get("/manager/review-queue", managers, handle(async (_req, res, actor) => {
  res.json({ ready: await getReviewQueue(actor) });
}));

careerRouter.post("/manager/signoffs", managers, handle(async (req, res, actor) => {
  const saved = await recordSignoff(actor, signoffBody.parse(req.body));
  res.status(saved.duplicate ? 200 : 201).json(saved);
}));

careerRouter.post("/manager/evidence/:evidenceId/void", managers, handle(async (req, res, actor) => {
  res.json(await voidEvidence(actor, req.params.evidenceId, voidBody.parse(req.body).reason));
}));

// ---- Approver and owner ----

const approvers = requireCareerMember("APPROVER", "OWNER");

careerRouter.post("/awards", approvers, handle(async (req, res, actor) => {
  res.status(201).json({ award: await awardCertification(actor, awardBody.parse(req.body)) });
}));

careerRouter.get("/owner/overview", approvers, handle(async (_req, res, actor) => {
  res.json(await getOverview(actor));
}));

// ---- Pay steps ----
// Only people given PAY_ADMIN, and only when the company has pay steps on.
// They are off for the pilot and no page links here.

const payAdmins = requireCareerMember("PAY_ADMIN");

careerRouter.get("/pay-steps", payAdmins, handle(async (_req, res, actor) => {
  res.json({ paySteps: await listPaySteps(actor) });
}));

careerRouter.post("/pay-steps", payAdmins, handle(async (req, res, actor) => {
  res.status(201).json({ payStep: await createPayStep(actor, payStepBody.parse(req.body)) });
}));
