import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, lessonInstances, lessonAudioCache, pathChanges } from "../../shared/schema";
import { adaptationEngine, honestPaceSummary, stretchSummary } from "../../server/adaptationEngine";
import { ADULT_GOAL_WORDING, kidFacingLessonGoal } from "../../shared/lessonGoal";
import { KID_SKILL_NAMES } from "../../shared/kidSkillNames";
import { QUIET_HILL_VERSES, quietHillVerseFor } from "../../shared/quietHill";
import { withPublicDomainScripture, publicDomainStoredScripture } from "../../server/devotionalService";
import { readFileSync } from "node:fs";
import path from "node:path";

let app: any;
const id = () => Math.random().toString(36).slice(2);
const today = () => new Date().toISOString().slice(0, 10);
let pinHash: string;

async function family(name = "Elijah") {
  const parent = request.agent(app);
  const email = `qc4-${id()}@example.com`;
  await parent.post("/api/auth/signup").send({ email, password: "password123" });
  const [user] = await db.select().from(users).where(eq(users.email, email));
  const username = `qc4-${id()}`;
  const [child] = await db.insert(children).values({ parentId: user.id, name, grade: "K", username, pinHash }).returning();
  await db.insert(childSettings).values({ childId: child.id });
  const kid = request.agent(app);
  expect((await kid.post("/api/auth/child/login").send({ username, pin: "1234" })).status).toBe(200);
  return { parent, kid, childId: child.id, parentId: user.id };
}

beforeAll(async () => {
  app = await getTestApp();
  pinHash = await bcrypt.hash("1234", 4);
});

describe("honesty: the stretch line on the parent card", () => {
  it("never says the day's cards were finished or that it was quick", () => {
    const line = stretchSummary("Elijah");
    expect(line).not.toMatch(/finished the day's cards|quickly/);
    expect(line).toContain("stretch activity");
  });

  it("rewords a stored old line on read and leaves other lines alone", () => {
    expect(honestPaceSummary("Elijah finished the day's cards quickly and accurately, so we added a stretch activity for days when there is room for more."))
      .toBe(stretchSummary("Elijah"));
    const other = "Elijah picked Number Hills (math) once.";
    expect(honestPaceSummary(other)).toBe(other);
  });

  it("the live case: an old stored line is shown reworded while one of today's activities is still waiting", async () => {
    const f = await family();
    // Two finished lessons and one still waiting, like the preview on Dec 29.
    for (const [skill, status] of [["Count to 10", "COMPLETED"], ["Read Emergent Texts", "COMPLETED"], ["Sharing with Others", "READY"]] as const) {
      await db.insert(lessonInstances).values({
        childId: f.childId, difficultyUsed: "easy", modeUsed: "hands_on", subject: "MATH", title: "Practice",
        objective: skill, targetSkillName: skill, steps: [], status, date: today(),
      } as any);
    }
    await db.insert(pathChanges).values({
      childId: f.childId,
      kind: "PACE",
      summary: "Elijah finished the day's cards quickly and accurately, so we added a stretch activity for days when there is room for more.",
      signals: [],
      change: { field: "dayLength", from: "normal", to: "stretch" },
    } as any);
    const { storage } = await import("../../server/storage");
    await storage.upsertChildAdaptationState(f.childId, { dayLength: "stretch" });
    const view = await adaptationEngine.getAdaptationView(f.childId);
    for (const line of view.summaryLines) {
      expect(line).not.toMatch(/finished the day's cards/);
      expect(line).not.toMatch(/quickly/);
    }
  });
});

describe("kid-friendly lesson goals", () => {
  const seeded = ["seedSkills.ts", "seedSkillsV2.ts"].flatMap((file) => {
    const source = readFileSync(path.resolve(import.meta.dirname, "../../server", file), "utf-8");
    return Array.from(source.matchAll(/name:\s*"([^"]+)"[^}]*?description:\s*"([^"]+)"/g), (m) => ({ name: m[1], description: m[2] }));
  });

  it("no kid-facing goal for a seeded skill uses adult standards wording", () => {
    expect(seeded.length).toBeGreaterThan(100);
    for (const { name, description } of seeded) {
      const goal = kidFacingLessonGoal({
        goal: `Today you will learn to ${description.toLowerCase()}.`,
        objective: description,
        targetSkillName: name,
      });
      expect(goal, name).toMatch(/^Today you will (learn to|practice) .+\.$/);
      expect(goal, name).not.toMatch(ADULT_GOAL_WORDING);
      expect(goal, name).not.toMatch(/emergent|purpose|\blearn learn\b/i);
    }
  });

  it("uses the kid-facing skill name", () => {
    expect(KID_SKILL_NAMES["Read Emergent Texts"]).toBe("Read a little book");
    expect(kidFacingLessonGoal({
      goal: "Today you will learn to read simple emergent-reader texts with purpose.",
      objective: "Read simple emergent-reader texts with purpose",
      targetSkillName: "Read Emergent Texts",
    })).toBe("Today you will learn to read a little book.");
  });

  it("an unmapped skill with adult wording never leaks it", () => {
    const goal = kidFacingLessonGoal({
      goal: "Today you will learn to decode multisyllabic words.",
      objective: "Decode multisyllabic words",
      targetSkillName: "Advanced Phonics",
    });
    expect(goal).not.toMatch(ADULT_GOAL_WORDING);
  });

  it("the lesson a child opens returns the kid-friendly goal", async () => {
    const f = await family();
    const [lesson] = await db.insert(lessonInstances).values({
      childId: f.childId, difficultyUsed: "easy", modeUsed: "hands_on", subject: "READING", title: "Practice",
      objective: "Read simple emergent-reader texts with purpose", targetSkillName: "Read Emergent Texts",
      goal: "Today you will learn to read simple emergent-reader texts with purpose.", steps: [], status: "READY", date: today(),
    } as any).returning();
    const res = await f.kid.get(`/api/adaptive/lessons/${lesson.id}`);
    expect(res.status).toBe(200);
    expect(res.body.goal).toBe("Today you will learn to read a little book.");
  });
});

describe("audio cache privacy", () => {
  async function clip(text: string) {
    const contentHash = createHash("sha256").update(`nova|0.9|${text.trim()}`).digest("hex");
    const [row] = await db.insert(lessonAudioCache).values({
      contentHash, text, voice: "nova", speed: "0.9",
      audioUrl: "data:audio/mpeg;base64,AAAA", wordTimestamps: [],
    }).returning();
    return row;
  }

  it("a family that asked for a clip can play it; another family cannot fetch it by id", async () => {
    const a = await family("Elijah");
    const b = await family("Other");
    const text = `Great job, Elijah ${id()}!`;
    const row = await clip(text);

    // Family A asks for the clip (cache hit, no OpenAI call) and is granted it.
    const made = await a.kid.post("/api/audio-cache").send({ text });
    expect(made.status).toBe(200);
    expect(made.body.id).toBe(row.id);
    expect((await a.kid.get(`/api/audio-cache/${row.id}`)).status).toBe(200);
    expect((await a.parent.get(`/api/audio-cache/${row.id}`)).status).toBe(200);

    // Family B knows the id but was never served the clip.
    expect((await b.parent.get(`/api/audio-cache/${row.id}`)).status).toBe(404);
    expect((await b.kid.get(`/api/audio-cache/${row.id}`)).status).toBe(404);

    // Once family B asks for the same text itself, it may play it.
    expect((await b.parent.post("/api/audio-cache").send({ text })).status).toBe(200);
    expect((await b.kid.get(`/api/audio-cache/${row.id}`)).status).toBe(200);
  });

  it("a clip nobody in the family asked for is not served, and signed-out users are refused", async () => {
    const a = await family();
    const row = await clip(`prewarmed ${id()}`);
    expect((await a.parent.get(`/api/audio-cache/${row.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/audio-cache/${row.id}`)).status).toBe(401);
  });
});

describe("AI devotionals use public-domain scripture", () => {
  const child = (faithMode: string) => ({ name: "Elijah", grade: "K", settings: { faithMode } }) as any;
  const base = { title: "t", explanation: "e", reflection: "r", prayerPrompt: "Dear God, hi.", deeperContext: "d" };

  it("the prompt no longer asks for NIrV or ICB and lists the public-domain verses", () => {
    const src = readFileSync(path.resolve(import.meta.dirname, "../../server/devotionalService.ts"), "utf-8");
    expect(src).not.toMatch(/child-friendly translation like NIrV/);
    expect(src).toMatch(/Berean Standard Bible \(BSB\)/);
    expect(src).toMatch(/King James Version \(KJV\)/);
  });

  it("replaces AI wording with the exact BSB wording for a known reference", () => {
    const out = withPublicDomainScripture(
      { ...base, scriptureReference: "John 3:16", scriptureText: "For God loved the world so much that he gave his one and only Son." },
      child("FAITH_FORWARD"), "2026-12-29",
    );
    expect(out.scriptureText).toBe(QUIET_HILL_VERSES.find((v) => v.scriptureReference === "John 3:16")!.scriptureText);
  });

  it("falls back to the day's public-domain verse when the reference is not in the set", () => {
    const out = withPublicDomainScripture(
      { ...base, scriptureReference: "Proverbs 3:5", scriptureText: "Trust in the LORD with all your heart." },
      child("FAITH_FORWARD"), "2026-12-29",
    );
    expect(out.scriptureText).toBe(quietHillVerseFor("2026-12-29").scriptureText);
    const values = withPublicDomainScripture(
      { ...base, scriptureReference: "Proverbs 3:5", scriptureText: "Trust in the LORD with all your heart." },
      child("VALUES_ONLY"), "2026-12-29",
    );
    expect(values.prayerPrompt).toBe("");
  });

  it("stored rows with unverified wording are shown with public-domain wording", () => {
    const row = { date: "2026-12-29", scriptureReference: "Psalm 118:24", scriptureText: "This is the day the Lord has made." };
    expect(publicDomainStoredScripture(row).scriptureText).toBe(QUIET_HILL_VERSES.find((v) => v.scriptureReference === "Psalm 118:24")!.scriptureText);
    const unknown = { date: "2026-12-29", scriptureReference: "Psalm 100:1", scriptureText: "Shout for joy to the LORD, all the earth." };
    expect(publicDomainStoredScripture(unknown).scriptureText).toBe(quietHillVerseFor("2026-12-29").scriptureText);
    const fallback = { date: "2026-12-29", scriptureReference: "Zephaniah 3:17", scriptureText: "The LORD your God is among you; He is mighty to save. He will rejoice over you with gladness." };
    expect(publicDomainStoredScripture(fallback)).toEqual(fallback);
  });
});
