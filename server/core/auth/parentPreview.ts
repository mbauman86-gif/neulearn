// True only while a parent is viewing the app as their child.
// An ordinary parent session keeps its userId too, so userId alone cannot tell the two apart.
export function isParentViewingAsChild(req: { session?: { userId?: string; impersonation?: unknown } }): boolean {
  return !!req.session?.userId && !!req.session?.impersonation;
}
