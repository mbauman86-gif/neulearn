import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { and, eq } from "drizzle-orm";
import { getTestApp } from "../setup/testApp";
import { db } from "../../server/db";
import { children, childSkillProgress, skills, users } from "../../shared/schema";
import {
  careerAssessments,
  careerAuditLog,
  careerAwards,
  careerCertifications,
  careerCompanies,
  careerCompetencies,
  careerCompetencyProgress,
  careerEvidence,
  careerLevelAssignments,
  careerLevelCertifications,
  careerLevels,
  careerMemberships,
  careerPaySteps,
  careerRoles,
  careerSignoffAuthority,
  careerSignoffs,
  type CareerAccessRole,
} from "../../shared/careerSchema";
import {
  evaluateFieldGate,
  evaluateKnowledgeGate,
  kidsMasteryLevel,
  type FieldSignoff,
  type KnowledgeAttempt,
} from "../../server/core/mastery/gates";
import { careerRouter } from "../../server/modules/career/routes";
import { addMonths, containsPayAmount, gradeCheck, localDate } from "../../server/modules/career/rules";
import { progressionEngine } from "../../server/progressionEngine";
import { SAMPLE_LOGINS, seedCareerSample } from "../../scripts/seedCareerSample";

// Automated acceptance checks 1 to 12 from ladder-mvp-design.md. Only Date is
// faked, so days can pass between requests while Postgres and HTTP stay real.

const PASSWORD = "career-test-password";
const QUESTIONS = [1, 2, 3, 4, 5].map((n) => ({
  id: `q${n}`,
  prompt: `Question ${n}`,
  options: [{ id: "a", text: "Right" }, { id: "b", text: "Wrong" }],
  correctOptionId: "a",
}));
const ALL_RIGHT = Object.fromEntries(QUESTIONS.map((q) => [q.id, "a"]));

let app: any;
let passwordHash: string;
let counter = 0;
const unique = (label: string) => `${label}-${process.pid}-${++counter}`;
const key = () => unique("client-key");

/** Noon Eastern on a February 2027 day, unless a UTC time is given. */
function setDay(day: number, utcTime = "17:00:00") {
  vi.setSystemTime(new Date(`2027-02-${String(day).padStart(2, "0")}T${utcTime}Z`));
}

async function addMember(companyId: string, accessRoles: CareerAccessRole[], managerMembershipId?: string) {
  const email = `${unique("member")}@example.test`;
  const [user] = await db.insert(users).values({ email, passwordHash, role: "CAREER" }).returning();
  const [member] = await db.insert(careerMemberships).values({
    companyId, userId: user.id, displayName: email, accessRoles, managerMembershipId,
  }).returning();
  return { ...member, email };
}

async function addCompetency(certificationId: string, sortOrder: number) {
  const [competency] = await db.insert(careerCompetencies).values({
    certificationId, name: `Skill ${sortOrder}`, standardText: "Test standard", sortOrder,
  }).returning();
  const checks = await db.insert(careerAssessments).values(["home", "office", "apartment"].map((contextTag) => ({
    competencyId: competency.id, kind: "CHECK", contextTag, status: "APPROVED",
    content: { title: `Check ${contextTag}`, questions: QUESTIONS },
  }))).returning();
  return { ...competency, checks };
}

async function buildCompany() {
  const [company] = await db.insert(careerCompanies).values({ name: unique("company") }).returning();
  const owner = await addMember(company.id, ["OWNER"]);
  const approver = await addMember(company.id, ["APPROVER"]);
  const manager = await addMember(company.id, ["MANAGER"], owner.id);
  const otherManager = await addMember(company.id, ["MANAGER"], owner.id);
  const tech = await addMember(company.id, ["EMPLOYEE"], manager.id);
  const [certification] = await db.insert(careerCertifications).values({
    companyId: company.id, name: "Test certification", status: "APPROVED", validMonths: 12,
  }).returning();
  const competencies = [await addCompetency(certification.id, 1), await addCompetency(certification.id, 2)];
  await db.insert(careerSignoffAuthority).values(
    [manager, approver].map((m) => ({ membershipId: m.id, certificationId: certification.id, grantedBy: owner.id })),
  );
  const [role] = await db.insert(careerRoles).values({
    companyId: company.id, name: "Test role", status: "APPROVED",
  }).returning();
  const levels = await db.insert(careerLevels).values([
    { roleId: role.id, name: "Level 1", rankOrder: 1 },
    { roleId: role.id, name: "Level 2", rankOrder: 2 },
  ]).returning();
  await db.insert(careerLevelCertifications).values({ levelId: levels[1].id, certificationId: certification.id });
  await db.insert(careerLevelAssignments).values({ membershipId: tech.id, levelId: levels[0].id, startedOn: "2027-01-01" });
  return { company, owner, approver, manager, otherManager, tech, certification, competencies, levels };
}
type World = Awaited<ReturnType<typeof buildCompany>>;

async function login(member: { email: string }) {
  const agent = request.agent(app);
  const res = await agent.post("/api/career/login").send({ email: member.email, password: PASSWORD });
  expect(res.status).toBe(200);
  return agent;
}
type Agent = Awaited<ReturnType<typeof login>>;

const submit = (agent: Agent, checkId: string, answers: Record<string, string> = ALL_RIGHT) =>
  agent.post(`/api/career/checks/${checkId}/submit`).send({ clientKey: key(), answers });

/** Five passes over two days and three situations, then a recheck a week later. */
async function proveKnowledge(tech: { email: string }, competencies: World["competencies"]) {
  const plan: Array<[day: number, checks: number[]]> = [[1, [0, 1, 2]], [2, [0, 1]], [9, [2]]];
  for (const [day, checks] of plan) {
    setDay(day);
    const agent = await login(tech);
    for (const competency of competencies) {
      for (const n of checks) expect((await submit(agent, competency.checks[n].id)).status).toBe(201);
    }
  }
}

function signoffForm(world: World, overrides: Record<string, unknown> = {}) {
  return {
    membershipId: world.tech.id,
    competencyId: world.competencies[0].id,
    observedOn: "2027-02-01",
    jobRef: "JOB-1",
    decision: "MEETS_STANDARD",
    clientKey: key(),
    ...overrides,
  };
}
const signOff = (agent: Agent, form: object) => agent.post("/api/career/manager/signoffs").send(form);

async function proveField(agent: Agent, world: World) {
  for (const competency of world.competencies) {
    for (const [observedOn, jobRef] of [["2027-02-01", "JOB-1"], ["2027-02-02", "JOB-2"]]) {
      const res = await signOff(agent, signoffForm(world, { competencyId: competency.id, observedOn, jobRef }));
      expect(res.status).toBe(201);
    }
  }
}

async function ladderCertification(agent: Agent) {
  const res = await agent.get("/api/career/me/ladder");
  expect(res.status).toBe(200);
  return res.body.certifications[0];
}

const award = (agent: Agent, world: World) =>
  agent.post("/api/career/awards").send({ membershipId: world.tech.id, certificationId: world.certification.id });

beforeAll(async () => {
  app = await getTestApp();
  passwordHash = await bcrypt.hash(PASSWORD, 4);
});

beforeEach(() => {
  process.env.CAREER_LADDER_ENABLED = "true";
  vi.useFakeTimers({ toFake: ["Date"] });
  setDay(10);
});

afterEach(() => {
  delete process.env.CAREER_LADDER_ENABLED;
  vi.useRealTimers();
});

afterAll(() => {
  delete process.env.CAREER_LADDER_ENABLED;
});

describe("check 1: off by default", () => {
  it("returns 403 for every career route when the flag is unset, login included", async () => {
    delete process.env.CAREER_LADDER_ENABLED;
    const routes = (careerRouter as any).stack.filter((layer: any) => layer.route)
      .flatMap((layer: any) => Object.keys(layer.route.methods).map((method) => ({ method, path: layer.route.path })));
    expect(routes.length).toBeGreaterThanOrEqual(14);
    for (const { method, path } of [...routes, { method: "get", path: "/no-such-route" }]) {
      const res = await (request(app) as any)[method](`/api/career${path.replace(/:\w+/g, "some-id")}`);
      expect(res.status, `${method} ${path}`).toBe(403);
      expect(res.body.error).toBe("Career ladder is disabled");
    }
  });

  it("stays off for any value other than true", async () => {
    process.env.CAREER_LADDER_ENABLED = "1";
    expect((await request(app).get("/api/career/me")).status).toBe(403);
  });
});

describe("check 2: who is refused", () => {
  it("refuses signed out visitors, parents and children", async () => {
    expect((await request(app).get("/api/career/me/ladder")).status).toBe(401);

    const parent = request.agent(app);
    const email = `${unique("parent")}@example.com`;
    await parent.post("/api/auth/signup").send({ email, password: PASSWORD });
    expect((await parent.get("/api/career/me/ladder")).status).toBe(401);
    expect((await parent.post("/api/career/login").send({ email, password: PASSWORD })).status).toBe(403);

    const username = unique("kid");
    const created = await parent.post("/api/children").send({
      name: "Test Kid", grade: "K", username, pin: "1234", faithMode: "FAITH_FORWARD", learningStyle: "BALANCED",
    });
    expect(created.status).toBe(200);
    const child = request.agent(app);
    expect((await child.post("/api/auth/child/login").send({ username, pin: "1234" })).status).toBe(200);
    expect((await child.get("/api/career/me/ladder")).status).toBe(401);
    expect((await child.get("/api/career/manager/team")).status).toBe(401);
  });

  it("does not let a parent who is also a member skip the career login, or the reverse", async () => {
    const world = await buildCompany();
    const asParent = request.agent(app);
    await asParent.post("/api/auth/login").send({ email: world.tech.email, password: PASSWORD });
    expect((await asParent.get("/api/career/me/ladder")).status).toBe(401);

    const asCareer = await login(world.tech);
    expect((await asCareer.get("/api/auth/me")).status).toBe(401);
  });

  it("refuses members of another company", async () => {
    const [ours, theirs] = [await buildCompany(), await buildCompany()];
    const outsider = await login(theirs.manager);
    const outsideOwner = await login(theirs.owner);
    const outsideTech = await login(theirs.tech);

    expect((await signOff(outsider, signoffForm(ours))).status).toBe(404);
    expect((await award(outsideOwner, ours)).status).toBe(404);
    expect((await outsideTech.get(`/api/career/checks/${ours.competencies[0].checks[0].id}`)).status).toBe(404);
    expect((await submit(outsideTech, ours.competencies[0].checks[0].id)).status).toBe(404);
    // Their own person, but a skill from our company.
    expect((await signOff(outsider, signoffForm(theirs, { competencyId: ours.competencies[0].id }))).status).toBe(404);

    const inside = await login(ours.manager);
    const { body } = await signOff(inside, signoffForm(ours));
    const voided = await outsideOwner.post(`/api/career/manager/evidence/${body.evidenceId}/void`).send({ reason: "no" });
    expect(voided.status).toBe(404);
    expect(JSON.stringify((await outsideOwner.get("/api/career/owner/overview")).body)).not.toContain(ours.tech.id);
  });

  it("checks the access role, and drops access as soon as a member is made inactive", async () => {
    const world = await buildCompany();
    const [tech, manager] = [await login(world.tech), await login(world.manager)];
    expect((await tech.get("/api/career/manager/team")).status).toBe(403);
    expect((await signOff(tech, signoffForm(world))).status).toBe(403);
    expect((await manager.get("/api/career/owner/overview")).status).toBe(403);
    expect((await award(manager, world)).status).toBe(403);

    await db.update(careerMemberships).set({ status: "INACTIVE" }).where(eq(careerMemberships.id, world.tech.id));
    expect((await tech.get("/api/career/me/ladder")).status).toBe(403);
  });

  it("shows a manager only their own people, and an owner everyone", async () => {
    const world = await buildCompany();
    const ids = async (member: { email: string }) =>
      (await (await login(member)).get("/api/career/manager/team")).body.people.map((p: any) => p.membershipId);
    expect(await ids(world.manager)).toEqual([world.tech.id]);
    expect(await ids(world.otherManager)).toEqual([]);
    expect((await ids(world.owner)).length).toBe(5);
    expect((await signOff(await login(world.otherManager), signoffForm(world))).status).toBe(404);
  });
});

describe("check 3: both kinds of proof", () => {
  it("does not treat perfect checks as ready for review", async () => {
    const world = await buildCompany();
    await proveKnowledge(world.tech, world.competencies);
    const certification = await ladderCertification(await login(world.tech));
    expect(certification.competencies.map((c: any) => c.knowledge.state)).toEqual(["COMPLETE", "COMPLETE"]);
    expect(certification.readyForReview).toBe(false);
    expect(certification.competencies[0].left).toEqual(["Get 2 field sign-offs on different jobs and days"]);

    const owner = await login(world.owner);
    expect((await owner.get("/api/career/manager/review-queue")).body.ready).toEqual([]);
    expect((await award(owner, world)).status).toBe(409);
    expect((await owner.get("/api/career/owner/overview")).body.pendingSignoffs).toHaveLength(2);
  });

  it("does not treat sign-offs without checks as ready for review", async () => {
    const world = await buildCompany();
    await proveField(await login(world.manager), world);
    const certification = await ladderCertification(await login(world.tech));
    expect(certification.competencies.map((c: any) => c.field.state)).toEqual(["COMPLETE", "COMPLETE"]);
    expect(certification.readyForReview).toBe(false);
    const owner = await login(world.owner);
    expect((await owner.get("/api/career/manager/review-queue")).body.ready).toEqual([]);
    expect((await award(owner, world)).status).toBe(409);
  });

  it("is ready with both, and a person makes the award once", async () => {
    const world = await buildCompany();
    await proveKnowledge(world.tech, world.competencies);
    setDay(10);
    await proveField(await login(world.manager), world);

    const owner = await login(world.owner);
    const { ready } = (await owner.get("/api/career/manager/review-queue")).body;
    expect(ready.map((r: any) => r.membershipId)).toEqual([world.tech.id]);
    expect(ready[0].competencies[0].proof[0]).toMatchObject({ jobRef: "JOB-1", signedBy: world.manager.email });
    expect(await db.select().from(careerAwards).where(eq(careerAwards.membershipId, world.tech.id))).toHaveLength(0);

    const awarded = await award(owner, world);
    expect(awarded.status).toBe(201);
    expect(awarded.body.award).toMatchObject({ awardedOn: "2027-02-10", expiresOn: "2028-02-10", status: "ACTIVE" });
    expect((await award(owner, world)).status).toBe(409);

    const overview = (await owner.get("/api/career/owner/overview")).body;
    expect(overview.certified[0]).toMatchObject({ membershipId: world.tech.id, award: { awardedBy: world.owner.email } });
    expect(overview.close).toEqual([]);
    expect((await ladderCertification(await login(world.tech))).award.status).toBe("ACTIVE");

    const log = await db.select().from(careerAuditLog).where(eq(careerAuditLog.companyId, world.company.id));
    expect(log.filter((l) => l.action === "SIGNOFF_RECORDED")).toHaveLength(4);
    expect(log.filter((l) => l.action === "CERTIFICATION_AWARDED")).toMatchObject([{ actorMembershipId: world.owner.id }]);
  });
});

describe("check 4: the knowledge gate", () => {
  const attempt = (observedOn: string, contextTag: string, itemsCorrect = 5): KnowledgeAttempt =>
    ({ observedOn, contextTag, itemsIssued: 5, itemsCorrect, passed: itemsCorrect >= 4 });
  const ready = [
    attempt("2027-02-01", "a"), attempt("2027-02-01", "b"), attempt("2027-02-01", "c"),
    attempt("2027-02-02", "a"), attempt("2027-02-02", "b"),
  ];

  it("refuses ten passes in one day, or in one situation", () => {
    const oneDay = Array.from({ length: 10 }, (_, i) => attempt("2027-02-01", `s${i}`));
    const oneSituation = Array.from({ length: 10 }, (_, i) => attempt(`2027-02-${10 + i}`, "same"));
    expect(evaluateKnowledgeGate(oneDay)).toMatchObject({ met: false, barMet: false });
    expect(evaluateKnowledgeGate(oneSituation)).toMatchObject({ met: false, barMet: false });
  });

  it("needs a passed recheck at least 7 days after the bar was first reached", () => {
    expect(evaluateKnowledgeGate(ready)).toMatchObject({ met: false, barMet: true, firstReadyOn: "2027-02-02" });
    expect(evaluateKnowledgeGate([...ready, attempt("2027-02-08", "c")]).met).toBe(false);
    expect(evaluateKnowledgeGate([...ready, attempt("2027-02-09", "c", 3)]).met).toBe(false);
    expect(evaluateKnowledgeGate([...ready, attempt("2027-02-09", "c")]))
      .toMatchObject({ met: true, recheckPassedOn: "2027-02-09" });
  });

  it("uses the last 10 attempts, so early misses fade and recent ones count", () => {
    const misses = Array.from({ length: 10 }, () => attempt("2027-01-15", "a", 0));
    const passes = Array.from({ length: 10 }, (_, i) => attempt(`2027-02-0${1 + (i % 2)}`, "abc"[i % 3]));
    expect(evaluateKnowledgeGate([...misses, ...passes]).barMet).toBe(true);
    expect(evaluateKnowledgeGate([...passes, ...misses]).barMet).toBe(false);
  });

  it("does not count a failed check as a situation or a day", () => {
    const failedThird = [...ready.filter((a) => a.contextTag !== "c"), attempt("2027-02-01", "a"), attempt("2027-02-03", "c", 3)];
    expect(evaluateKnowledgeGate(failedThird).contexts).toEqual(["a", "b"]);
  });

  it("holds through the API: ten passes today leave the gate open", async () => {
    const world = await buildCompany();
    const agent = await login(world.tech);
    for (let i = 0; i < 10; i++) await submit(agent, world.competencies[0].checks[i % 3].id);
    const [competency] = (await ladderCertification(agent)).competencies;
    expect(competency.knowledge).toMatchObject({ state: "IN_PROGRESS", attempts: 10, daysPassed: 1, situationsPassed: 3 });
    expect(competency.left).toContain("Pass checks on 1 more day");
  });
});

describe("check 5: who can sign", () => {
  it("never lets anyone sign for themselves", async () => {
    const world = await buildCompany();
    // The strongest case: an owner who is an employee and holds authority.
    await db.update(careerMemberships).set({ accessRoles: ["OWNER", "EMPLOYEE"] }).where(eq(careerMemberships.id, world.owner.id));
    await db.insert(careerSignoffAuthority).values({ membershipId: world.owner.id, certificationId: world.certification.id });
    const owner = await login(world.owner);
    const res = await signOff(owner, signoffForm(world, { membershipId: world.owner.id }));
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/your own/);
    const selfAward = await owner.post("/api/career/awards")
      .send({ membershipId: world.owner.id, certificationId: world.certification.id });
    expect(selfAward.status).toBe(403);
  });

  it("refuses a signer without authority, or whose authority was revoked", async () => {
    const world = await buildCompany();
    expect((await signOff(await login(world.owner), signoffForm(world))).status).toBe(403);
    await db.update(careerSignoffAuthority).set({ revokedAt: new Date() })
      .where(eq(careerSignoffAuthority.membershipId, world.manager.id));
    expect((await signOff(await login(world.manager), signoffForm(world))).status).toBe(403);
    expect(await db.select().from(careerEvidence).where(eq(careerEvidence.membershipId, world.tech.id))).toHaveLength(0);
  });

  it("ignores self, unauthorized and Not yet sign-offs in the gate itself", () => {
    const good = (n: number): FieldSignoff => ({
      observedOn: `2027-02-0${n}`, jobRef: `J${n}`, decision: "MEETS_STANDARD", signerId: "boss", signerHadAuthority: true,
    });
    expect(evaluateFieldGate("me", [good(1), good(2)]).met).toBe(true);
    expect(evaluateFieldGate("me", [good(1), { ...good(2), signerId: "me" }]).met).toBe(false);
    expect(evaluateFieldGate("me", [good(1), { ...good(2), signerHadAuthority: false }]).met).toBe(false);
    expect(evaluateFieldGate("me", [good(1), { ...good(2), decision: "NOT_YET" }]).met).toBe(false);
    expect(evaluateFieldGate("me", [good(1), { ...good(2), jobRef: "J1" }]).met).toBe(false);
  });

  it("needs a note for Not yet, and shows it to the employee", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    expect((await signOff(manager, signoffForm(world, { decision: "NOT_YET", note: "  " }))).status).toBe(400);
    const note = "Slow down on step 2 and try again next week";
    expect((await signOff(manager, signoffForm(world, { decision: "NOT_YET", note }))).status).toBe(201);
    const { evidence } = (await (await login(world.tech)).get("/api/career/me/evidence")).body;
    expect(evidence).toMatchObject([{ result: "NOT_YET", note, signedBy: world.manager.email }]);
  });

  it("accepts a job number only", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    for (const jobRef of ["", "12 Main Street", "Smith", "Smith, 1042"]) {
      expect((await signOff(manager, signoffForm(world, { jobRef }))).status, jobRef).toBe(400);
    }
  });
});

describe("check 6: dates are the company's dates", () => {
  it("counts 8:30 PM Eastern on that date, in winter and summer", () => {
    expect(localDate(new Date("2027-02-03T01:30:00Z"), "America/New_York")).toBe("2027-02-02");
    expect(localDate(new Date("2027-07-03T00:30:00Z"), "America/New_York")).toBe("2027-07-02");
  });

  it("records evening work on the right day through the API", async () => {
    const world = await buildCompany();
    setDay(3, "01:30:00"); // 8:30 PM Eastern on Feb 2, already Feb 3 in UTC
    const manager = await login(world.manager);
    expect((await signOff(manager, signoffForm(world, { observedOn: "2027-02-03" }))).status).toBe(400);
    expect((await signOff(manager, signoffForm(world, { observedOn: "2027-02-02" }))).status).toBe(201);
    const check = await submit(await login(world.tech), world.competencies[0].checks[0].id);
    expect(check.body.result.observedOn).toBe("2027-02-02");
    expect((await db.select().from(careerEvidence).where(eq(careerEvidence.membershipId, world.tech.id)))
      .map((e) => e.observedOn)).toEqual(["2027-02-02", "2027-02-02"]);
  });

  it("counts two sign-offs on one date as one day", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    await signOff(manager, signoffForm(world, { jobRef: "JOB-1" }));
    await signOff(manager, signoffForm(world, { jobRef: "JOB-2" }));
    const [competency] = (await ladderCertification(await login(world.tech))).competencies;
    expect(competency.field).toMatchObject({ state: "IN_PROGRESS", signoffs: 2, jobs: 2, days: 1 });
    expect(competency.left).toContain("Get 1 more field sign-off on a different day");
  });

  it("refuses dates that do not exist, and keeps month ends sensible", async () => {
    const world = await buildCompany();
    expect((await signOff(await login(world.manager), signoffForm(world, { observedOn: "2026-02-30" }))).status).toBe(400);
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  });
});

describe("check 7: scores divide by questions issued", () => {
  it("scores one right answer out of five issued as 20%", async () => {
    expect(gradeCheck(QUESTIONS, { q1: "a" })).toEqual({ itemsIssued: 5, itemsCorrect: 1 });
    const world = await buildCompany();
    const res = await submit(await login(world.tech), world.competencies[0].checks[0].id, { q1: "a", extra: "a" });
    expect(res.body.result).toMatchObject({ scorePercent: 20, itemsIssued: 5, itemsCorrect: 1, result: "NOT_YET" });
  });
});

describe("check 8: sending twice creates one record", () => {
  it("saves one sign-off, even when both copies arrive together", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    const form = signoffForm(world);
    const together = await Promise.all([signOff(manager, form), signOff(manager, form)]);
    const later = await signOff(manager, form);
    expect(together.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(later.body).toEqual({ duplicate: true, evidenceId: together[0].body.evidenceId });

    const evidence = await db.select().from(careerEvidence).where(eq(careerEvidence.clientKey, form.clientKey));
    expect(evidence).toHaveLength(1);
    expect(await db.select().from(careerSignoffs).where(eq(careerSignoffs.evidenceId, evidence[0].id))).toHaveLength(1);
    expect(await db.select().from(careerAuditLog).where(eq(careerAuditLog.companyId, world.company.id))).toHaveLength(1);
  });

  it("refuses a key reused for a different form, by the same person or someone else", async () => {
    const world = await buildCompany();
    const form = signoffForm(world);
    expect((await signOff(await login(world.manager), form)).status).toBe(201);
    expect((await signOff(await login(world.manager), { ...form, jobRef: "JOB-9" })).status).toBe(409);
    expect((await signOff(await login(world.approver), form)).status).toBe(409);
  });

  it("saves one check result", async () => {
    const world = await buildCompany();
    const agent = await login(world.tech);
    const [first, second] = world.competencies[0].checks;
    const body = { clientKey: key(), answers: ALL_RIGHT };
    expect((await agent.post(`/api/career/checks/${first.id}/submit`).send(body)).status).toBe(201);
    // The first result stands, whatever the second copy says.
    const again = await agent.post(`/api/career/checks/${first.id}/submit`).send({ ...body, answers: {} });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ duplicate: true, result: { scorePercent: 100 } });
    expect((await agent.post(`/api/career/checks/${second.id}/submit`).send(body)).status).toBe(409);
    expect(await db.select().from(careerEvidence).where(eq(careerEvidence.membershipId, world.tech.id))).toHaveLength(1);
  });
});

describe("known gap: the same sign-off filled in again as a new form", () => {
  const fieldRows = (world: World) => db.select().from(careerEvidence).where(and(
    eq(careerEvidence.membershipId, world.tech.id), eq(careerEvidence.kind, "FIELD")));

  it("saves one record and answers kindly when the same sign-off comes in with a new key", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    const first = await signOff(manager, signoffForm(world));
    expect(first.status).toBe(201);

    const again = await signOff(manager, signoffForm(world, { jobRef: "job-1" }));
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({
      duplicate: true, alreadyRecorded: true, evidenceId: first.body.evidenceId, recordedDecision: "MEETS_STANDARD",
    });
    expect(again.body.message).toMatch(/^Already recorded/);

    const rows = await fieldRows(world);
    expect(rows).toHaveLength(1);
    expect(await db.select().from(careerSignoffs).where(eq(careerSignoffs.evidenceId, rows[0].id))).toHaveLength(1);
    expect(await db.select().from(careerAuditLog).where(eq(careerAuditLog.companyId, world.company.id))).toHaveLength(1);
  });

  it("keeps the first record when the new form has a different decision, and says so", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    const first = await signOff(manager, signoffForm(world));
    const changed = await signOff(manager, signoffForm(world, { decision: "NOT_YET", note: "Needs another ride" }));
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ duplicate: true, evidenceId: first.body.evidenceId, recordedDecision: "MEETS_STANDARD" });
    expect(changed.body.message).toContain("void it first");
    const rows = await fieldRows(world);
    expect(rows).toHaveLength(1);
    expect(rows[0].result).toBe("PASS");
  });

  it("treats the same person, skill, day and job signed by a second signer as already recorded", async () => {
    const world = await buildCompany();
    const first = await signOff(await login(world.manager), signoffForm(world));
    const other = await signOff(await login(world.approver), signoffForm(world));
    expect(other.status).toBe(200);
    expect(other.body.evidenceId).toBe(first.body.evidenceId);
    expect(await fieldRows(world)).toHaveLength(1);
  });

  it("saves one record when two new forms for the same sign-off arrive together", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    const both = await Promise.all([signOff(manager, signoffForm(world)), signOff(manager, signoffForm(world))]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await fieldRows(world)).toHaveLength(1);
  });

  it("still saves sign-offs on a different job, a different day or a different skill", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    expect((await signOff(manager, signoffForm(world))).status).toBe(201);
    expect((await signOff(manager, signoffForm(world, { jobRef: "JOB-2" }))).status).toBe(201);
    expect((await signOff(manager, signoffForm(world, { observedOn: "2027-02-02" }))).status).toBe(201);
    expect((await signOff(manager, signoffForm(world, { competencyId: world.competencies[1].id }))).status).toBe(201);
    expect(await fieldRows(world)).toHaveLength(4);
  });

  it("lets a sign-off be recorded again after the earlier one was voided", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    const first = await signOff(manager, signoffForm(world));
    const voided = await manager.post(`/api/career/manager/evidence/${first.body.evidenceId}/void`).send({ reason: "Wrong job number" });
    expect(voided.status).toBe(200);
    const again = await signOff(manager, signoffForm(world));
    expect(again.status).toBe(201);
    expect(again.body.duplicate).toBe(false);
    expect(await fieldRows(world)).toHaveLength(2);
  });

  it("is enforced by the database itself", async () => {
    const world = await buildCompany();
    const first = await signOff(await login(world.manager), signoffForm(world));
    const [row] = await db.select().from(careerEvidence).where(eq(careerEvidence.id, first.body.evidenceId));
    const { id, createdAt, ...copy } = row;
    const failure = await db.insert(careerEvidence).values({ ...copy, clientKey: key() }).then(() => null, (e) => e);
    expect(failure, "the database should refuse a second live copy").not.toBeNull();
    const cause = failure.cause ?? failure;
    expect(cause.code).toBe("23505");
    expect(cause.constraint).toBe("career_evidence_field_once_idx");
  });
});

describe("check 9: voided evidence", () => {
  it("stops counting, stays in history, and is logged", async () => {
    const world = await buildCompany();
    const manager = await login(world.manager);
    await proveField(manager, world);
    const [row] = await db.select().from(careerEvidence).where(and(
      eq(careerEvidence.membershipId, world.tech.id), eq(careerEvidence.competencyId, world.competencies[0].id)));
    const voidIt = (agent: Agent, reason = "Wrong job number") =>
      agent.post(`/api/career/manager/evidence/${row.id}/void`).send({ reason });

    expect((await voidIt(manager, "")).status).toBe(400);
    expect((await voidIt(await login(world.otherManager))).status).toBe(403);
    expect((await voidIt(manager)).body).toEqual({ evidenceId: row.id, activeAwardNeedsReview: false });
    expect((await voidIt(manager)).status).toBe(409);

    const tech = await login(world.tech);
    const { competencies } = await ladderCertification(tech);
    expect(competencies[0].field).toMatchObject({ state: "IN_PROGRESS", signoffs: 1 });
    expect(competencies[1].field.state).toBe("COMPLETE");
    const { evidence } = (await tech.get("/api/career/me/evidence")).body;
    expect(evidence).toHaveLength(4);
    expect(evidence.find((e: any) => e.id === row.id)).toMatchObject({ voided: true, voidReason: "Wrong job number" });

    const [progress] = await db.select().from(careerCompetencyProgress).where(and(
      eq(careerCompetencyProgress.membershipId, world.tech.id),
      eq(careerCompetencyProgress.competencyId, world.competencies[0].id)));
    expect(progress.fieldState).toBe("IN_PROGRESS");
    const log = await db.select().from(careerAuditLog).where(eq(careerAuditLog.entityId, row.id));
    expect(log).toMatchObject([{ action: "EVIDENCE_VOIDED", actorMembershipId: world.manager.id }]);
  });

  it("flags an active award for review but does not change it", async () => {
    const world = await buildCompany();
    await proveKnowledge(world.tech, world.competencies);
    setDay(10);
    await proveField(await login(world.manager), world);
    const owner = await login(world.owner);
    expect((await award(owner, world)).status).toBe(201);
    const [check] = await db.select().from(careerEvidence).where(and(
      eq(careerEvidence.membershipId, world.tech.id), eq(careerEvidence.kind, "KNOWLEDGE")));
    const res = await owner.post(`/api/career/manager/evidence/${check.id}/void`).send({ reason: "Bad question" });
    expect(res.body.activeAwardNeedsReview).toBe(true);
    const [kept] = await db.select().from(careerAwards).where(eq(careerAwards.membershipId, world.tech.id));
    expect(kept.status).toBe("ACTIVE");
  });
});

describe("check 10: only approved content reaches an employee", () => {
  it("hides and refuses draft checks, certifications and roles", async () => {
    const world = await buildCompany();
    const [draftCheck] = await db.insert(careerAssessments).values({
      competencyId: world.competencies[0].id, kind: "CHECK", contextTag: "draft-situation",
      content: { title: "Draft check", questions: QUESTIONS },
    }).returning();
    const [draftCertification] = await db.insert(careerCertifications).values({
      companyId: world.company.id, name: "Draft certification",
    }).returning();
    await db.insert(careerLevelCertifications).values({ levelId: world.levels[1].id, certificationId: draftCertification.id });
    // Its check is approved, but the certification around it is not.
    const underDraft = await addCompetency(draftCertification.id, 1);

    const tech = await login(world.tech);
    const ladder = JSON.stringify((await tech.get("/api/career/me/ladder")).body);
    expect(ladder).toContain("Test certification");
    expect(ladder).not.toMatch(/draft/i);
    for (const id of [draftCheck.id, underDraft.checks[0].id]) {
      expect((await tech.get(`/api/career/checks/${id}`)).status).toBe(404);
      expect((await submit(tech, id)).status).toBe(404);
    }
    const manager = await login(world.manager);
    expect((await signOff(manager, signoffForm(world, { competencyId: underDraft.id }))).status).toBe(404);

    await db.update(careerRoles).set({ status: "DRAFT" }).where(eq(careerRoles.companyId, world.company.id));
    expect((await tech.get("/api/career/me/ladder")).body).toMatchObject({ level: null, certifications: [] });
  });

  it("never sends the right answers to the client", async () => {
    const world = await buildCompany();
    const tech = await login(world.tech);
    const check = await tech.get(`/api/career/checks/${world.competencies[0].checks[0].id}`);
    expect(check.body.check.questions).toHaveLength(5);
    const ladder = await tech.get("/api/career/me/ladder");
    expect(JSON.stringify([check.body, ladder.body])).not.toContain("correctOptionId");
  });
});

describe("check 11: pay steps are labels, and off", () => {
  it("rejects amounts and percents in any common form", () => {
    for (const text of ["$5", "5%", "Step 2 + $1", "25.50", "Step 2.50", "Step 1500", "1,000", "two dollars",
      "ten percent", "Step 2, 25 more", "€20", "＄５", "Step 25 an hour"]) {
      expect(containsPayAmount(text), text).toBe(true);
    }
    for (const text of ["Step 2", "Level 3", "Senior step", "After review with the owner"]) {
      expect(containsPayAmount(text), text).toBe(false);
    }
  });

  it("is off by default, refuses amounts when on, and is hidden from managers and owners", async () => {
    const world = await buildCompany();
    const payAdmin = await login(await addMember(world.company.id, ["PAY_ADMIN"]));
    const create = (body: object) => payAdmin.post("/api/career/pay-steps").send(body);
    expect((await create({ label: "Step 2" })).status).toBe(403);
    expect((await payAdmin.get("/api/career/pay-steps")).status).toBe(403);

    await db.update(careerCompanies).set({ payStepsEnabled: true }).where(eq(careerCompanies.id, world.company.id));
    for (const body of [{ label: "$2 raise" }, { label: "Step 2", conditionsNote: "adds 5%" }, { label: "Step 2", amount: 25 }]) {
      expect((await create(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await create({ label: "Step 2" })).status).toBe(201);
    expect(await db.select().from(careerPaySteps).where(eq(careerPaySteps.companyId, world.company.id))).toHaveLength(1);
    expect((await payAdmin.get("/api/career/pay-steps")).body.paySteps).toMatchObject([{ label: "Step 2" }]);

    for (const member of [world.manager, world.owner, world.tech]) {
      const agent = await login(member);
      expect((await agent.get("/api/career/pay-steps")).status).toBe(403);
      expect((await agent.post("/api/career/pay-steps").send({ label: "Step 3" })).status).toBe(403);
    }
    const manager = await login(world.manager);
    expect(JSON.stringify((await manager.get("/api/career/manager/team")).body)).not.toMatch(/Step 2|pay/i);
  });
});

describe("check 12: the kids' settings match updateChildMastery", () => {
  type Step = { at: Date; isCorrect: boolean; contextTag?: string };
  const at = (hours: number) => new Date(Date.UTC(2027, 0, 1) + hours * 3600000);

  // A small seeded generator, so a failure can be repeated.
  function randomHistory(seed: number): Step[] {
    let state = seed * 7919 + 1;
    const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
    const accuracy = 0.75 + next() * 0.25;
    const situations = 2 + Math.floor(next() * 5);
    let hours = 0;
    return Array.from({ length: 25 }, () => {
      hours += next() * 40;
      return {
        at: at(hours),
        isCorrect: next() < accuracy,
        contextTag: next() < 0.1 ? undefined : `s${Math.floor(next() * situations)}`,
      };
    });
  }

  const histories: Record<string, Step[]> = {
    "steady and perfect": Array.from({ length: 20 }, (_, i) => ({ at: at(i * 24), isCorrect: true, contextTag: `s${i % 6}` })),
    "exactly 80%": Array.from({ length: 15 }, (_, i) => ({ at: at(i * 24), isCorrect: i % 5 !== 0, contextTag: `s${i % 4}` })),
    "one situation": Array.from({ length: 12 }, (_, i) => ({ at: at(i * 24), isCorrect: true, contextTag: "same" })),
    "one day": Array.from({ length: 12 }, (_, i) => ({ at: at(i), isCorrect: true, contextTag: `s${i}` })),
    "falls apart after promotion": Array.from({ length: 16 }, (_, i) => ({ at: at(i * 24), isCorrect: i < 8, contextTag: `s${i % 5}` })),
    ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`random ${i + 1}`, randomHistory(i + 1)])),
  };

  it("agrees after every attempt in every sample history", async () => {
    const [parent] = await db.insert(users).values({ email: `${unique("kids")}@example.com`, passwordHash: "x" }).returning();
    const [child] = await db.insert(children).values({
      parentId: parent.id, name: "Gate Kid", grade: "1", username: unique("gate-kid"), pinHash: "x",
    }).returning();
    const seen = new Set<string>();

    for (const [name, history] of Object.entries(histories)) {
      const [skill] = await db.insert(skills).values({
        subject: "MATH", strand: "gate_test", gradeLevel: "1", name: unique("gate-skill"), description: "fixture",
      }).returning();
      for (let i = 0; i < history.length; i++) {
        const { at: when, ...outcome } = history[i];
        vi.setSystemTime(when);
        await progressionEngine.updateChildMastery(child.id, skill.id, outcome);
        const [progress] = await db.select().from(childSkillProgress).where(eq(childSkillProgress.skillId, skill.id));
        const ours = kidsMasteryLevel(history.slice(0, i + 1));
        expect(ours, `${name}, attempt ${i + 1}`).toBe(progress.masteryLevel);
        seen.add(ours);
      }
    }
    // Proves the samples reach every level, so agreement is not agreement on nothing.
    expect(Array.from(seen).sort()).toEqual(["DEVELOPING", "FLUENT", "PROFICIENT", "TRANSFER"]);
  });
});

describe("sample seed", () => {
  it("adds sample logins once, and a sample tech can pass a sample check", async () => {
    expect(await seedCareerSample(PASSWORD)).toEqual({ created: true });
    expect(await seedCareerSample(PASSWORD)).toEqual({ created: false });

    const tech = await login({ email: SAMPLE_LOGINS.employee });
    const certification = await ladderCertification(tech);
    expect(certification.name).toBe("Inspection basics (sample, not a Smoke Alert standard)");
    expect(certification.competencies.map((c: any) => c.checks.length)).toEqual([3, 3, 3]);

    const checkId = certification.competencies[0].checks[1].id;
    const [stored] = await db.select().from(careerAssessments).where(eq(careerAssessments.id, checkId));
    const rightAnswer = stored.content.questions![0];
    expect(rightAnswer.options.find((o) => o.id === rightAnswer.correctOptionId)!.text).toBe("The work order");
    const answers = Object.fromEntries(stored.content.questions!.map((q) => [q.id, q.correctOptionId]));
    expect((await submit(tech, checkId, answers)).body.result.scorePercent).toBe(100);

    const team = (await (await login({ email: SAMPLE_LOGINS.manager })).get("/api/career/manager/team")).body;
    expect(team.canSign).toHaveLength(3);
    expect(team.canSign[0].checklist.length).toBeGreaterThan(0);
    await login({ email: SAMPLE_LOGINS.owner });
  });
});
