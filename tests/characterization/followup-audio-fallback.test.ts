import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings, lessonAudioCache } from "../../shared/schema";

// Follow-up fix 2: when the paid AI voice is disabled (no key, or a placeholder like the
// live preview's "preview-...-key"), a cache miss on /api/audio-cache must fail gracefully
// with a browser-voice fallback, must NOT call the paid provider, and must never return the
// provider's error message or the key. Cached audio and privacy grants are preserved.
describe("follow-up: audio-cache graceful fallback when AI voice is disabled", () => {
  let app: any;
  let pinHash: string;
  const PLACEHOLDER = "preview-super-secret-placeholder-key";
  let prevKey: string | undefined;
  const id = () => Math.random().toString(36).slice(2);

  async function family(name = "Elijah") {
    const parent = request.agent(app);
    const email = `faf-${id()}@example.com`;
    await parent.post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const username = `faf-${id()}`;
    const [child] = await db.insert(children).values({ parentId: user.id, name, grade: "K", username, pinHash }).returning();
    await db.insert(childSettings).values({ childId: child.id });
    const kid = request.agent(app);
    await kid.post("/api/auth/child/login").send({ username, pin: "1234" });
    return { parent, kid, childId: child.id };
  }

  async function clip(text: string) {
    const contentHash = createHash("sha256").update(`nova|0.9|${text.trim()}`).digest("hex");
    const [row] = await db
      .insert(lessonAudioCache)
      .values({ contentHash, text, voice: "nova", speed: "0.9", audioUrl: "data:audio/mpeg;base64,QUJD", wordTimestamps: [] })
      .returning();
    return row;
  }

  beforeAll(async () => {
    app = await getTestApp();
    pinHash = await bcrypt.hash("1234", 4);
    prevKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = PLACEHOLDER; // simulate the disabled preview key
  });

  afterAll(() => {
    if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevKey;
  });

  it("a cache miss returns a graceful browser fallback, not a 500, and never leaks the key", async () => {
    const a = await family();
    const text = `Never synthesized before ${id()}`;
    const res = await a.kid.post("/api/audio-cache").send({ text });
    expect(res.status).toBe(200);
    expect(res.body.fallback).toBe("browser");
    expect(res.body.audio).toBeUndefined();
    // The provider's 401 text and the placeholder key must never reach the client.
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain(PLACEHOLDER);
    expect(serialized.toLowerCase()).not.toContain("api key");
    expect(serialized.toLowerCase()).not.toContain("incorrect");
  });

  it("a cached clip is still served and granted even while AI voice is disabled", async () => {
    const a = await family();
    const text = `Already cached ${id()}`;
    const row = await clip(text);

    const res = await a.kid.post("/api/audio-cache").send({ text });
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(row.id);
    expect(res.body.cached).toBe(true);
    expect(res.body.audio).toBeTruthy();
    // The clip was granted to this family, so it can fetch it by id.
    expect((await a.kid.get(`/api/audio-cache/${row.id}`)).status).toBe(200);
  });
});
