import { storage } from "../../storage";

/**
 * May this session reach this child's data? A child reaches only their own. A parent
 * reaches only their own children's. Anyone else is refused.
 */
export async function canReachChild(req: any, childId: unknown): Promise<boolean> {
  if (typeof childId !== "string" || !childId) return false;
  const { childId: sessionChild, userId } = req.session ?? {};
  if (sessionChild && sessionChild !== childId) return false;
  if (userId) {
    const child = await storage.getChildById(childId);
    return !!child && child.parentId === userId;
  }
  return !!sessionChild;
}
