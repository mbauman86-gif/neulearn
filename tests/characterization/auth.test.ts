import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { getTestApp } from "../setup/testApp";

// Characterizes current parent + child auth behavior (routes.ts) before
// Slice 0 extracts it into modules/auth. Any future refactor of this flow
// must keep these green — that's the point of characterizing first.
describe("auth characterization", () => {
  let app: any;

  beforeAll(async () => {
    app = await getTestApp();
  });

  function uniqueEmail() {
    return `parent-${Math.random().toString(36).slice(2)}@example.com`;
  }

  it("signs up a new parent, creates a session, and returns the user", async () => {
    const email = uniqueEmail();
    const res = await request(app)
      .post("/api/auth/signup")
      .send({ email, password: "password123" });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email, role: "PARENT" });
    expect(res.headers["set-cookie"]).toBeDefined();
  });

  it("rejects signup with an already-registered email", async () => {
    const email = uniqueEmail();
    await request(app).post("/api/auth/signup").send({ email, password: "password123" });

    const res = await request(app)
      .post("/api/auth/signup")
      .send({ email, password: "password123" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already registered/i);
  });

  it("logs in with correct credentials and rejects wrong ones", async () => {
    const email = uniqueEmail();
    await request(app).post("/api/auth/signup").send({ email, password: "password123" });

    const good = await request(app).post("/api/auth/login").send({ email, password: "password123" });
    expect(good.status).toBe(200);
    expect(good.body.user.email).toBe(email);

    const bad = await request(app).post("/api/auth/login").send({ email, password: "wrong" });
    expect(bad.status).toBe(401);
  });

  it("rejects /api/auth/me without a session", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("round-trips signup -> me using the session cookie", async () => {
    const email = uniqueEmail();
    const agent = request.agent(app);

    await agent.post("/api/auth/signup").send({ email, password: "password123" });
    const me = await agent.get("/api/auth/me");

    expect(me.status).toBe(200);
    expect(me.body.email).toBe(email);
    expect(me.body.role).toBe("PARENT");
  });

  it("creates a child, then logs the child in by username/pin", async () => {
    const email = uniqueEmail();
    const agent = request.agent(app);
    await agent.post("/api/auth/signup").send({ email, password: "password123" });

    const username = `kid-${Math.random().toString(36).slice(2)}`;
    const createChild = await agent.post("/api/children").send({
      name: "Test Kid",
      grade: "K",
      username,
      pin: "1234",
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    });
    expect(createChild.status).toBe(200);

    const childLogin = await request(app)
      .post("/api/auth/child/login")
      .send({ username, pin: "1234" });

    expect(childLogin.status).toBe(200);
    expect(childLogin.body.child).toMatchObject({ name: "Test Kid", grade: "K" });
  });

  it("rejects child login with the wrong pin", async () => {
    const email = uniqueEmail();
    const agent = request.agent(app);
    await agent.post("/api/auth/signup").send({ email, password: "password123" });

    const username = `kid-${Math.random().toString(36).slice(2)}`;
    await agent.post("/api/children").send({
      name: "Test Kid",
      grade: "K",
      username,
      pin: "1234",
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    });

    const res = await request(app).post("/api/auth/child/login").send({ username, pin: "0000" });
    expect(res.status).toBe(401);
  });
});
