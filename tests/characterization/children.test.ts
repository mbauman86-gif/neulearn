import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { getTestApp } from "../setup/testApp";

// Characterizes current children CRUD behavior (routes.ts) before Slice 0's
// eventual modules/children extraction. Must stay green through that move.
describe("children characterization", () => {
  let app: any;

  beforeAll(async () => {
    app = await getTestApp();
  });

  function uniqueEmail() {
    return `parent-${Math.random().toString(36).slice(2)}@example.com`;
  }

  async function signedInAgent() {
    const agent = request.agent(app);
    const email = uniqueEmail();
    await agent.post("/api/auth/signup").send({ email, password: "password123" });
    return agent;
  }

  it("rejects unauthenticated access to /api/children", async () => {
    const res = await request(app).get("/api/children");
    expect(res.status).toBe(401);
  });

  it("creates a child and lists it back under the owning parent", async () => {
    const agent = await signedInAgent();
    const username = `kid-${Math.random().toString(36).slice(2)}`;

    const create = await agent.post("/api/children").send({
      name: "Listed Kid",
      grade: "2nd",
      username,
      pin: "4321",
      faithMode: "VALUES_ONLY",
      learningStyle: "DIGITAL_LIGHT",
    });
    expect(create.status).toBe(200);
    // Grade gets normalized server-side ("2nd" -> "2").
    expect(create.body.grade).toBe("2");

    const list = await agent.get("/api/children");
    expect(list.status).toBe(200);
    expect(list.body).toContainEqual(
      expect.objectContaining({ id: create.body.id, name: "Listed Kid", username }),
    );
  });

  it("rejects creating a child with an already-taken username", async () => {
    const agent = await signedInAgent();
    const username = `kid-${Math.random().toString(36).slice(2)}`;
    const payload = {
      name: "First",
      grade: "K",
      username,
      pin: "1111",
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    };

    const first = await agent.post("/api/children").send(payload);
    expect(first.status).toBe(200);

    const second = await agent.post("/api/children").send({ ...payload, name: "Second" });
    expect(second.status).toBe(400);
    expect(second.body.error).toMatch(/already taken/i);
  });

  it("does not leak one parent's children to another parent", async () => {
    const agentA = await signedInAgent();
    await agentA.post("/api/children").send({
      name: "A's Kid",
      grade: "K",
      username: `kid-a-${Math.random().toString(36).slice(2)}`,
      pin: "1234",
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    });

    const agentB = await signedInAgent();
    const listB = await agentB.get("/api/children");
    expect(listB.status).toBe(200);
    expect(listB.body).toEqual([]);
  });

  it("lets a parent update their own child's name via PATCH", async () => {
    const agent = await signedInAgent();
    const create = await agent.post("/api/children").send({
      name: "Before",
      grade: "K",
      username: `kid-${Math.random().toString(36).slice(2)}`,
      pin: "1234",
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    });

    const patch = await agent.patch(`/api/children/${create.body.id}`).send({ name: "After" });
    expect(patch.status).toBe(200);

    const list = await agent.get("/api/children");
    expect(list.body).toContainEqual(expect.objectContaining({ id: create.body.id, name: "After" }));
  });
});
