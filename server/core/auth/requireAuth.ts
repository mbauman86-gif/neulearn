// Moved out of routes.ts as-is so module routers (community, ai-tutor, ...)
// can depend on core/ instead of reaching back into routes.ts. Behavior unchanged.
export function requireAuth(req: any, res: any, next: any) {
  console.log('[AUTH] Checking session:', {
    hasUserId: !!req.session.userId,
    hasChildId: !!req.session.childId,
    role: req.session.role,
    path: req.path,
    sessionID: req.sessionID
  });

  if (!req.session.userId && !req.session.childId) {
    console.log('[AUTH] Unauthorized - no valid session');
    return res.status(401).json({ error: "Unauthorized" });
  }

  console.log('[AUTH] Authorized session');
  next();
}
