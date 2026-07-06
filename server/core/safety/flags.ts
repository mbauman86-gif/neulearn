/**
 * Wall B (Child-Safety / Privacy Core) kill switches.
 *
 * ARCHITECTURE.md §0/§7: the community routes and the free-text ai-teacher
 * routes were found live and ungated — no consent gate, no age/identity
 * verification, no moderation pipeline. They must be dead at the switch
 * level (403, regardless of auth) until Wall B is real and, for community,
 * external counsel has signed off (see the counsel gate in ARCHITECTURE.md §7).
 *
 * Both flags default OFF. Nothing in this codebase should ever rely on an
 * unset env var meaning "on".
 */
export function isFeatureEnabled(envVar: string): boolean {
  return process.env[envVar] === "true";
}

export function requireFlag(envVar: string, featureName: string) {
  return function (_req: any, res: any, next: any) {
    if (!isFeatureEnabled(envVar)) {
      return res.status(403).json({ error: `${featureName} is disabled` });
    }
    next();
  };
}
