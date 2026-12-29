import { Router } from "express";
import { storage } from "../../storage";
import { requireAuth } from "../../core/auth/requireAuth";
import { getSkillEvidence, listSkillEvidence } from "../../core/mastery/evidence";

// Parent mastery evidence. Read only, and only for the child's own parent.
export const masteryRouter = Router();

const forParent = (fn: (req: any, res: any, childId: string) => Promise<unknown>) => async (req: any, res: any) => {
  try {
    const parentId = req.session.userId;
    if (!parentId || req.session.role !== "PARENT") return res.status(403).json({ error: "Parent access only" });
    const { childId } = req.params;
    const child = await storage.getChildById(childId);
    if (!child || child.parentId !== parentId) return res.status(403).json({ error: "Not your child" });
    return await fn(req, res, childId);
  } catch (error: any) {
    console.error("[mastery] evidence failed:", error);
    res.status(500).json({ error: "Could not load skill evidence" });
  }
};

masteryRouter.get("/api/parent/children/:childId/skill-evidence", requireAuth, forParent(async (_req, res, childId) => {
  res.json(await listSkillEvidence(childId));
}));

masteryRouter.get("/api/parent/children/:childId/skill-evidence/:skillId", requireAuth, forParent(async (req, res, childId) => {
  const evidence = await getSkillEvidence(childId, req.params.skillId);
  if (!evidence) return res.status(404).json({ error: "Skill not found" });
  res.json(evidence);
}));
