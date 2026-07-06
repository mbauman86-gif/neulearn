import { describe, it, expect, beforeAll, afterEach } from "vitest";
import request from "supertest";
import { getTestApp } from "../setup/testApp";

// ARCHITECTURE.md §0/§7: the community routes and the free-text ai-teacher
// routes were found live and ungated. This is the "dead at the switch
// level" gate — 403 regardless of auth state, with no way to reach the
// handler body while the flag is off.
describe("Slice 0 kill switches", () => {
  let app: any;

  beforeAll(async () => {
    app = await getTestApp();
  });

  afterEach(() => {
    delete process.env.COMMUNITY_ENABLED;
    delete process.env.AI_TUTOR_FREETEXT;
  });

  describe("COMMUNITY_ENABLED", () => {
    it("returns 403 for every community route when unset (default off), unauthenticated", async () => {
      const res = await request(app).get("/api/community/profile");
      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/disabled/i);
    });

    it("returns 403 even for a route that would otherwise 400 on bad input", async () => {
      // ensure-state-group 400s on missing `state` if it ever reached the handler —
      // proves the flag check runs before body validation, not just before auth.
      const res = await request(app).post("/api/community/ensure-state-group").send({});
      expect(res.status).toBe(403);
    });

    it("does NOT return 403 once the flag is true (falls through to the next gate)", async () => {
      process.env.COMMUNITY_ENABLED = "true";
      const res = await request(app).get("/api/community/profile");
      // No session cookie sent, so it should now reach requireAuth and 401 —
      // proving the flag, not auth, was what produced the 403 above.
      expect(res.status).toBe(401);
    });
  });

  describe("AI_TUTOR_FREETEXT", () => {
    it("returns 403 for the free-text message route when unset (default off), unauthenticated", async () => {
      const res = await request(app)
        .post("/api/ai-teacher/message")
        .send({ message: "hello" });
      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/disabled/i);
    });

    it("returns 403 for every route in the ai-teacher family", async () => {
      const getRes = await request(app).get("/api/ai-teacher/session/does-not-matter");
      expect(getRes.status).toBe(403);

      const speakRes = await request(app).post("/api/ai-teacher/speak").send({ text: "hi" });
      expect(speakRes.status).toBe(403);

      const endRes = await request(app).post("/api/ai-teacher/session/does-not-matter/end");
      expect(endRes.status).toBe(403);
    });

    it("does NOT return 403 once the flag is true (falls through to the next gate)", async () => {
      process.env.AI_TUTOR_FREETEXT = "true";
      const res = await request(app).post("/api/ai-teacher/message").send({ message: "hello" });
      expect(res.status).toBe(401);
    });
  });
});
