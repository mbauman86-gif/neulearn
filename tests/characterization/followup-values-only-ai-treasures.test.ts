import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { users, children, childSettings } from "../../shared/schema";
import { TREASURES } from "../../shared/treasures";
import { hasFaithText } from "../../shared/faithFilter";

// Mock OpenAI so the AI tutor returns a controllable reply with no network or spend.
const holder = vi.hoisted(() => ({ reply: "" }));
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: async () => ({ choices: [{ message: { content: holder.reply } }] }) } };
    audio = {
      speech: { create: async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }) },
      transcriptions: { create: async () => ({ words: [], duration: 0 }) },
    };
  },
}));

// Follow-up fix 4: the reviewer's missing Values Only coverage for the AI tutor
// (/api/ai-teacher/message) and for treasure/trophy content. A faith-enabled child must
// still receive appropriate faith content.
describe("follow-up: Values Only covers the AI tutor and treasures", () => {
  let app: any;
  let pinHash: string;
  let prevFlag: string | undefined;
  const id = () => Math.random().toString(36).slice(2);

  async function family(faithMode: string) {
    const email = `fvo-${id()}@example.com`;
    await request.agent(app).post("/api/auth/signup").send({ email, password: "password123" });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    const username = `fvo-${id()}`;
    const [child] = await db.insert(children).values({ parentId: user.id, name: "Kid", grade: "2", username, pinHash }).returning();
    await db.insert(childSettings).values({ childId: child.id, faithMode });
    const kid = request.agent(app);
    await kid.post("/api/auth/child/login").send({ username, pin: "1234" });
    return { childId: child.id, kid };
  }

  beforeAll(async () => {
    app = await getTestApp();
    pinHash = await bcrypt.hash("1234", 4);
    prevFlag = process.env.AI_TUTOR_FREETEXT;
    process.env.AI_TUTOR_FREETEXT = "true"; // reach the flag-gated tutor route
  });

  afterAll(() => {
    if (prevFlag === undefined) delete process.env.AI_TUTOR_FREETEXT;
    else process.env.AI_TUTOR_FREETEXT = prevFlag;
  });

  const FAITH_REPLY = "God loves you and is proud of you. Two plus two is four. Let's pray about it.";

  it("the AI tutor reply is stripped of faith content for a Values Only child", async () => {
    const { kid } = await family("VALUES_ONLY");
    holder.reply = FAITH_REPLY;
    const res = await kid.post("/api/ai-teacher/message").send({ message: "I need help with math" });
    expect(res.status).toBe(200);
    const content: string = res.body.assistantMessage.content;
    expect(hasFaithText(content)).toBe(false);
    expect(content).not.toMatch(/God|pray/);
    // The non-faith part of the answer still reaches the child.
    expect(content).toContain("Two plus two is four.");
  });

  it("a faith-enabled child still receives the faith encouragement from the AI tutor", async () => {
    const { kid } = await family("FAITH_FORWARD");
    holder.reply = FAITH_REPLY;
    const res = await kid.post("/api/ai-teacher/message").send({ message: "I need help with math" });
    expect(res.status).toBe(200);
    const content: string = res.body.assistantMessage.content;
    expect(content).toContain("God loves you");
    expect(content).toContain("Two plus two is four.");
  });

  it("no treasure or trophy in the catalog carries faith content", () => {
    for (const t of TREASURES) {
      expect(hasFaithText(JSON.stringify(t)), t.id).toBe(false);
    }
    // The win badges (trophies) are present and neutral.
    expect(TREASURES.some((t) => t.id === "trophy" && t.source === "challenge_win")).toBe(true);
  });

  it("the world/treasures response carries no faith content for a Values Only child", async () => {
    const { childId, kid } = await family("VALUES_ONLY");
    const res = await kid.get("/api/world/" + childId);
    expect(res.status).toBe(200);
    expect(hasFaithText(JSON.stringify(res.body))).toBe(false);
    // Quiet Hill (faith) is off for a Values Only child.
    expect((await kid.get("/api/world/" + childId + "/quiet-hill")).status).toBe(404);
  });

  it("a faith-enabled child can still reach Quiet Hill", async () => {
    const { childId, kid } = await family("FULL_DISCIPLESHIP");
    const res = await kid.get("/api/world/" + childId + "/quiet-hill");
    expect(res.status).toBe(200);
  });
  it("the AI tutor voice uses the browser fallback when paid voice is disabled", async () => {
    const previous = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "preview-disabled-key";
    try {
      const { kid } = await family("VALUES_ONLY");
      const res = await kid.post("/api/ai-teacher/speak").send({ message: "unused", text: "Two plus two is four." });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ fallback: "browser" });
    } finally {
      if (previous === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = previous;
    }
  });
});
