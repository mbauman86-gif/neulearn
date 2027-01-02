import type { NextFunction, Request, Response } from "express";
import { canReachChild } from "./core/auth/childAccess";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { children, childSettings } from "@shared/schema";
import { filterFaithContent, hasFaithText, type FaithContext } from "@shared/faithFilter";
import { storage } from "./storage";

/** Filter every API JSON response at delivery time, so switching a child to Values Only
 * also covers lessons, tasks and queues that were created before the switch. */
export async function viewerHidesFaith(req: any): Promise<boolean> {
  const id = req.session?.childId ?? req.session?.impersonation?.childId;
  if (!id) return false;
  return (await storage.getChildSettings(id))?.faithMode === "VALUES_ONLY";
}

export async function faithAudioGuard(req: any, res: Response, next: NextFunction) {
  try {
    const path: string = req.path;
    const post = req.method === "POST" && (path === "/api/audio-cache" || /^\/api\/adaptive\/lessons\/[^/]+\/audio(-with-timestamps)?$/.test(path));
    const get = req.method === "GET" && /^\/api\/audio-cache\/[^/]+$/.test(path);
    if (!post && !get) return next();

    let hide = await viewerHidesFaith(req);
    const lessonMatch = path.match(/^\/api\/adaptive\/lessons\/([^/]+)\//);
    if (!hide && lessonMatch && req.session?.userId) {
      const lesson = await storage.getLessonInstanceById(lessonMatch[1]);
      if (lesson && await canReachChild(req, lesson.childId)) {
        hide = (await storage.getChildSettings(lesson.childId))?.faithMode === "VALUES_ONLY";
      }
    }
    if (!hide) return next();
    let texts: unknown[] = [req.body?.text, req.body?.stepContent];
    if (get) {
      const cached = await storage.getAudioCacheById(path.split("/").pop()!);
      texts = [cached?.text];
    }
    if (texts.some(hasFaithText)) {
      return res.status(404).json({ error: "This audio is not available." });
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function faithResponseFilter(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith("/api")) return next();
  const original = res.json.bind(res);
  res.json = function (body: any) {
    const s: any = (req as any).session;
    const childId: string | undefined = s?.childId;
    const userId: string | undefined = s?.userId;
    if (!childId && !userId) return original(body);

    void (async () => {
      try {
        let ctx: FaithContext | null = null;
        if (childId) {
          const [settings] = await db.select({ faithMode: childSettings.faithMode })
            .from(childSettings).where(eq(childSettings.childId, childId));
          if (settings?.faithMode === "VALUES_ONLY") ctx = { hide: true };
        } else if (userId) {
          const rows = await db.select({ childId: children.id, faithMode: childSettings.faithMode })
            .from(children)
            .innerJoin(childSettings, eq(childSettings.childId, children.id))
            .where(eq(children.parentId, userId));
          const viewing = s?.impersonation?.childId;
          if (viewing && rows.some((r) => r.childId === viewing && r.faithMode === "VALUES_ONLY")) {
            ctx = { hide: true };
          } else if (rows.some((r) => r.faithMode === "VALUES_ONLY")) {
            const map = new Map(rows.map((r) => [r.childId, r.faithMode === "VALUES_ONLY"]));
            let hide = false;
            const parts = req.path.split("/");
            for (const p of parts) if (map.has(p)) hide = map.get(p)!;
            if (typeof req.query?.childId === "string" && map.has(req.query.childId)) hide = map.get(req.query.childId)!;
            if (typeof req.body?.childId === "string" && map.has(req.body.childId)) hide = map.get(req.body.childId)!;
            ctx = { hide, children: map };
          }
        }
        if (!res.headersSent) original(ctx ? filterFaithContent(body, ctx) : body);
      } catch (err) {
        console.error("[faith] could not check content settings:", err);
        if (!res.headersSent) res.status(500), original({ error: "Could not load this content. Please try again." });
      }
    })();
    return res;
  } as Response["json"];
  next();
}
