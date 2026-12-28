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

// P0-6: every cross-family social surface is dead at the switch level behind
// COMMUNITY_ENABLED (default off -> 403 regardless of auth). These app.use() gates
// run BEFORE the handler, so even a logged-in child in Family A can never reach a
// child in Family B while the flag is off. This is the live two-family lockdown
// the acceptance check calls for, expressed as fast in-process requests.
describe("P0-6 cross-family social lockdown (COMMUNITY_ENABLED)", () => {
  let app: any;

  beforeAll(async () => {
    app = await getTestApp();
  });

  afterEach(() => {
    delete process.env.COMMUNITY_ENABLED;
  });

  function uniqueEmail() {
    return `social-${Math.random().toString(36).slice(2)}@example.com`;
  }

  function uniqueUsername(prefix: string) {
    return `${prefix}-${Math.random().toString(36).slice(2)}`;
  }

  // Every social-family route the acceptance check names, as [method, path].
  const SOCIAL_ROUTES: Array<[("get" | "post"), string]> = [
    ["get", "/api/social/search?q=anybody"],
    ["post", "/api/social/buddies/request"],
    ["get", "/api/social/feed"],
    ["get", "/api/social/notifications"],
    ["get", "/api/social/notifications/all"],
    ["get", "/api/buddy-profile/some-child-id"],
    ["get", "/api/parent/social/buddy-requests"],
  ];

  it("returns 403 (not 401) for every social-family route when the flag is unset, unauthenticated", async () => {
    for (const [method, path] of SOCIAL_ROUTES) {
      const res = await request(app)[method](path).send({});
      expect(res.status, `${method.toUpperCase()} ${path} should 403 while community is off`).toBe(403);
      expect(res.body.error).toMatch(/disabled/i);
    }
  });

  it("still returns 403 for a logged-in child trying to reach social routes (gate beats auth)", async () => {
    // A real child session — the gate must fire before the handler's child check.
    const parentAgent = request.agent(app);
    await parentAgent.post("/api/auth/signup").send({ email: uniqueEmail(), password: "password123" });
    const username = uniqueUsername("kid");
    await parentAgent.post("/api/children").send({
      name: "Gated Kid",
      grade: "K",
      username,
      pin: "1234",
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    });

    const childAgent = request.agent(app);
    const login = await childAgent.post("/api/auth/child/login").send({ username, pin: "1234" });
    expect(login.status).toBe(200);

    for (const [method, path] of SOCIAL_ROUTES) {
      const res = await childAgent[method](path).send({});
      expect(res.status, `authenticated child hitting ${method.toUpperCase()} ${path} should still 403`).toBe(403);
    }
  });

  it("a child in Family A cannot search for or send a buddy request to a child in Family B (403)", async () => {
    // Family A: parent + child (the would-be requester, logged in).
    const parentA = request.agent(app);
    await parentA.post("/api/auth/signup").send({ email: uniqueEmail(), password: "password123" });
    const usernameA = uniqueUsername("familya");
    await parentA.post("/api/children").send({
      name: "Child A",
      grade: "K",
      username: usernameA,
      pin: "1111",
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    });

    // Family B: parent + child (the target of discovery).
    const parentB = request.agent(app);
    await parentB.post("/api/auth/signup").send({ email: uniqueEmail(), password: "password123" });
    const usernameB = uniqueUsername("familyb");
    await parentB.post("/api/children").send({
      name: "Child B",
      grade: "K",
      username: usernameB,
      pin: "2222",
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    });

    const childA = request.agent(app);
    const loginA = await childA.post("/api/auth/child/login").send({ username: usernameA, pin: "1111" });
    expect(loginA.status).toBe(200);

    // Child A tries to discover Child B by username — blocked at the switch.
    const search = await childA.get(`/api/social/search?q=${encodeURIComponent(usernameB)}`);
    expect(search.status).toBe(403);

    // Child A tries to send Child B a buddy request — blocked at the switch.
    const req = await childA.post("/api/social/buddies/request").send({ receiverUsername: usernameB });
    expect(req.status).toBe(403);
  });

  it("GET /api/features reports both gated features off by default", async () => {
    const res = await request(app).get("/api/features");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ communityEnabled: false, aiTutorEnabled: false });
  });
});
