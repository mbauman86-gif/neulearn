import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db as sharedDb } from "../../db";
import {
  careerAssessments,
  careerAuditLog,
  careerAwards,
  careerCertifications,
  careerCompetencies,
  careerEvidence,
  careerLevelAssignments,
  careerLevelCertifications,
  careerLevels,
  careerMemberships,
  careerPaySteps,
  careerRoles,
  careerSignoffAuthority,
  careerSignoffs,
  type CareerAward,
  type CareerCertification,
  type CareerMembership,
  type CareerSignoffDecision,
} from "@shared/careerSchema";
import { scoreRate } from "../../core/mastery/gates";
import { hasRole, type CareerActor } from "./requireCareerMember";
import { addMonths, gradeCheck, localDate } from "./rules";
import {
  allProofsComplete,
  knowledgeConfig,
  loadStandings,
  saveProgress,
  type CompetencyStanding,
  type Queryable,
} from "./standings";

// db.ts exports a union of two drivers. Both are PgDatabase, which is all this needs.
const db = sharedDb as unknown as Queryable;

/** An expected refusal, safe to show to the person using the app. */
export class CareerError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const today = (actor: CareerActor) => localDate(new Date(), actor.company.timezone);

async function audit(q: Queryable, actor: CareerActor, action: string, entityType: string, entityId: string) {
  await q.insert(careerAuditLog).values({
    companyId: actor.company.id, actorMembershipId: actor.member.id, action, entityType, entityId,
  });
}

/** Serializes changes to one person's record, so a void and an award cannot cross. */
async function lockMember(q: Queryable, membershipId: string) {
  await q.select({ id: careerMemberships.id }).from(careerMemberships)
    .where(eq(careerMemberships.id, membershipId)).for("update");
}

// ---- Lookups, always scoped to the actor's company ----

/** Approvers and owners see the whole company. Managers see only their own people. */
async function visiblePeople(actor: CareerActor): Promise<CareerMembership[]> {
  const everyone: CareerMembership[] = await db.select().from(careerMemberships)
    .where(and(eq(careerMemberships.companyId, actor.company.id), eq(careerMemberships.status, "ACTIVE")))
    .orderBy(asc(careerMemberships.displayName));
  if (hasRole(actor.member, "APPROVER", "OWNER")) return everyone;
  return everyone.filter((m) => m.managerMembershipId === actor.member.id && m.id !== actor.member.id);
}

async function findVisiblePerson(actor: CareerActor, membershipId: string) {
  const person = (await visiblePeople(actor)).find((m) => m.id === membershipId);
  if (!person) throw new CareerError(404, "That person is not on your team");
  return person;
}

async function approvedCertifications(actor: CareerActor): Promise<CareerCertification[]> {
  return db.select().from(careerCertifications)
    .where(and(
      eq(careerCertifications.companyId, actor.company.id),
      eq(careerCertifications.kind, "INTERNAL"),
      eq(careerCertifications.status, "APPROVED"),
    ))
    .orderBy(asc(careerCertifications.name));
}

async function findApprovedCompetency(actor: CareerActor, competencyId: string) {
  const [row] = await db
    .select({ competency: careerCompetencies })
    .from(careerCompetencies)
    .innerJoin(careerCertifications, eq(careerCompetencies.certificationId, careerCertifications.id))
    .where(and(
      eq(careerCompetencies.id, competencyId),
      eq(careerCertifications.companyId, actor.company.id),
      eq(careerCertifications.status, "APPROVED"),
    ));
  if (!row) throw new CareerError(404, "That skill was not found");
  return row.competency;
}

async function memberNames(actor: CareerActor): Promise<Map<string, string>> {
  const rows = await db.select({ id: careerMemberships.id, name: careerMemberships.displayName })
    .from(careerMemberships).where(eq(careerMemberships.companyId, actor.company.id));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Only approved checks on approved certifications in this company ever get past here. */
async function findApprovedCheck(actor: CareerActor, assessmentId: string) {
  const [row] = await db
    .select({ assessment: careerAssessments, competency: careerCompetencies })
    .from(careerAssessments)
    .innerJoin(careerCompetencies, eq(careerAssessments.competencyId, careerCompetencies.id))
    .innerJoin(careerCertifications, eq(careerCompetencies.certificationId, careerCertifications.id))
    .where(and(
      eq(careerAssessments.id, assessmentId),
      eq(careerAssessments.kind, "CHECK"),
      eq(careerAssessments.status, "APPROVED"),
      eq(careerCertifications.companyId, actor.company.id),
      eq(careerCertifications.status, "APPROVED"),
    ));
  const questions = row?.assessment.content.questions ?? [];
  if (!row || questions.length === 0) throw new CareerError(404, "That check was not found");
  return { ...row, questions };
}

// ---- Awards ----

function isCurrent(award: CareerAward, onDate: string): boolean {
  return award.status === "ACTIVE" && (award.expiresOn === null || award.expiresOn >= onDate);
}

async function loadAwards(q: Queryable, membershipIds: string[]): Promise<CareerAward[]> {
  if (membershipIds.length === 0) return [];
  return q.select().from(careerAwards)
    .where(inArray(careerAwards.membershipId, membershipIds))
    .orderBy(desc(careerAwards.createdAt));
}

/** The award to show: a current one if there is one, otherwise the latest. */
function awardView(awards: CareerAward[], membershipId: string, certificationId: string, onDate: string) {
  const mine = awards.filter((a) => a.membershipId === membershipId && a.certificationId === certificationId);
  const award = mine.find((a) => isCurrent(a, onDate)) ?? mine[0];
  if (!award) return null;
  return {
    id: award.id,
    status: award.status === "ACTIVE" && !isCurrent(award, onDate) ? "EXPIRED" : award.status,
    awardedOn: award.awardedOn,
    expiresOn: award.expiresOn,
    awardedBy: award.awardedBy,
  };
}

function competencyView(s: CompetencyStanding) {
  return {
    id: s.competency.id,
    name: s.competency.name,
    knowledge: {
      state: s.knowledgeState,
      attempts: s.knowledge.attempts,
      recentScorePercent: Math.floor(s.knowledge.rate * 100),
      situationsPassed: s.knowledge.contexts.length,
      daysPassed: s.knowledge.days.length,
    },
    field: {
      state: s.fieldState,
      signoffs: s.field.signoffs,
      jobs: s.field.jobs.length,
      days: s.field.days.length,
    },
    needsRefresher: s.needsRefresher,
    complete: s.complete,
    left: s.left,
  };
}

// ---- Employee ----

export async function getLadder(actor: CareerActor) {
  const person = { name: actor.member.displayName, company: actor.company.name };
  const [current] = await db
    .select({ level: careerLevels, role: careerRoles })
    .from(careerLevelAssignments)
    .innerJoin(careerLevels, eq(careerLevelAssignments.levelId, careerLevels.id))
    .innerJoin(careerRoles, eq(careerLevels.roleId, careerRoles.id))
    .where(and(
      eq(careerLevelAssignments.membershipId, actor.member.id),
      isNull(careerLevelAssignments.endedOn),
      eq(careerRoles.status, "APPROVED"),
    ));
  if (!current) return { person, role: null, level: null, nextLevel: null, certifications: [] };

  const levels = await db.select().from(careerLevels)
    .where(eq(careerLevels.roleId, current.role.id)).orderBy(asc(careerLevels.rankOrder));
  const next = levels.find((l) => l.rankOrder > current.level.rankOrder);
  const links = await db
    .select({ link: careerLevelCertifications, certification: careerCertifications })
    .from(careerLevelCertifications)
    .innerJoin(careerCertifications, eq(careerLevelCertifications.certificationId, careerCertifications.id))
    .where(and(
      inArray(careerLevelCertifications.levelId, levels.map((l) => l.id)),
      eq(careerCertifications.companyId, actor.company.id),
      eq(careerCertifications.status, "APPROVED"),
    ))
    .orderBy(asc(careerCertifications.name));

  const certifications = Array.from(new Map(links.map((l) => [l.certification.id, l.certification])).values());
  const certificationIds = certifications.map((c) => c.id);
  const standings = await loadStandings(db, [actor.member.id], certificationIds);
  const awards = await loadAwards(db, [actor.member.id]);
  const checks = certificationIds.length === 0 ? [] : await db
    .select({ assessment: careerAssessments })
    .from(careerAssessments)
    .innerJoin(careerCompetencies, eq(careerAssessments.competencyId, careerCompetencies.id))
    .where(and(
      inArray(careerCompetencies.certificationId, certificationIds),
      eq(careerAssessments.kind, "CHECK"),
      eq(careerAssessments.status, "APPROVED"),
    ))
    .orderBy(asc(careerAssessments.contextTag), asc(careerAssessments.id));

  const levelView = (l: typeof current.level) => ({ id: l.id, name: l.name, summary: l.summary });
  return {
    person,
    role: { id: current.role.id, name: current.role.name },
    level: levelView(current.level),
    nextLevel: next ? levelView(next) : null,
    certifications: certifications.map((c) => {
      const mine = standings(actor.member.id, c.id);
      const award = awardView(awards, actor.member.id, c.id, today(actor));
      return {
        id: c.id,
        name: c.name,
        kind: c.kind,
        requiredForNextLevel: links.some(
          (l) => l.certification.id === c.id && l.link.levelId === next?.id && l.link.required,
        ),
        award: award && { status: award.status, awardedOn: award.awardedOn, expiresOn: award.expiresOn },
        readyForReview: award?.status !== "ACTIVE" && allProofsComplete(mine),
        competencies: mine.map((s) => ({
          ...competencyView(s),
          standard: s.competency.standardText,
          checks: checks
            .filter(({ assessment: a }) => a.competencyId === s.competency.id)
            .map(({ assessment: a }) => ({ id: a.id, title: a.content.title, situation: a.contextTag })),
        })),
      };
    }),
  };
}

export async function getCheck(actor: CareerActor, assessmentId: string) {
  const { assessment, questions } = await findApprovedCheck(actor, assessmentId);
  return {
    id: assessment.id,
    title: assessment.content.title,
    situation: assessment.contextTag,
    // Picked field by field so the correct answer can never ride along.
    questions: questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      options: q.options.map((o) => ({ id: o.id, text: o.text })),
    })),
  };
}

export async function submitCheck(
  actor: CareerActor,
  assessmentId: string,
  input: { clientKey: string; answers: Record<string, string> },
) {
  const { assessment, competency, questions } = await findApprovedCheck(actor, assessmentId);
  const { itemsIssued, itemsCorrect } = gradeCheck(questions, input.answers);
  const passed = scoreRate(itemsCorrect, itemsIssued) >= knowledgeConfig(competency).minRate;

  return db.transaction(async (tx) => {
    await lockMember(tx, actor.member.id);
    const [created] = await tx.insert(careerEvidence).values({
      membershipId: actor.member.id,
      competencyId: competency.id,
      assessmentId: assessment.id,
      assessmentVersion: assessment.version,
      kind: "KNOWLEDGE",
      result: passed ? "PASS" : "NOT_YET",
      itemsIssued,
      itemsCorrect,
      contextTag: assessment.contextTag,
      observedOn: today(actor),
      clientKey: input.clientKey,
    }).onConflictDoNothing({ target: careerEvidence.clientKey }).returning();

    if (created) await saveProgress(tx, actor.member.id, competency);
    const evidence = created ?? (await tx.select().from(careerEvidence)
      .where(eq(careerEvidence.clientKey, input.clientKey)))[0];
    if (evidence.membershipId !== actor.member.id || evidence.assessmentId !== assessment.id) {
      throw new CareerError(409, "That submission key was already used for something else");
    }
    return {
      duplicate: !created,
      result: {
        evidenceId: evidence.id,
        result: evidence.result,
        itemsIssued: evidence.itemsIssued,
        itemsCorrect: evidence.itemsCorrect,
        scorePercent: Math.floor(scoreRate(evidence.itemsCorrect ?? 0, evidence.itemsIssued ?? 0) * 100),
        observedOn: evidence.observedOn,
      },
    };
  });
}

export async function getMyEvidence(actor: CareerActor) {
  const rows = await db
    .select({ evidence: careerEvidence, competency: careerCompetencies.name, signerId: careerSignoffs.signerMembershipId })
    .from(careerEvidence)
    .innerJoin(careerCompetencies, eq(careerEvidence.competencyId, careerCompetencies.id))
    .leftJoin(careerSignoffs, eq(careerSignoffs.evidenceId, careerEvidence.id))
    .where(eq(careerEvidence.membershipId, actor.member.id))
    .orderBy(desc(careerEvidence.observedOn), desc(careerEvidence.createdAt));
  const names = await memberNames(actor);
  return rows.map(({ evidence: e, competency, signerId }) => ({
    id: e.id,
    kind: e.kind,
    competency,
    result: e.result,
    observedOn: e.observedOn,
    situation: e.contextTag,
    jobRef: e.jobRef,
    note: e.note,
    itemsIssued: e.itemsIssued,
    itemsCorrect: e.itemsCorrect,
    signedBy: signerId ? names.get(signerId) ?? null : null,
    voided: e.voidedAt !== null,
    voidReason: e.voidReason,
  }));
}

// ---- Manager, approver and owner views ----

async function peopleView(actor: CareerActor) {
  const people = await visiblePeople(actor);
  const ids = people.map((p) => p.id);
  const certifications = await approvedCertifications(actor);
  const standings = await loadStandings(db, ids, certifications.map((c) => c.id));
  const awards = await loadAwards(db, ids);
  const names = await memberNames(actor);
  const levels = ids.length === 0 ? [] : await db
    .select({ membershipId: careerLevelAssignments.membershipId, name: careerLevels.name })
    .from(careerLevelAssignments)
    .innerJoin(careerLevels, eq(careerLevelAssignments.levelId, careerLevels.id))
    .where(and(inArray(careerLevelAssignments.membershipId, ids), isNull(careerLevelAssignments.endedOn)));

  return people.map((p) => ({
    membershipId: p.id,
    name: p.displayName,
    location: p.locationLabel,
    isEmployee: hasRole(p, "EMPLOYEE"),
    isSelf: p.id === actor.member.id,
    level: levels.find((l) => l.membershipId === p.id)?.name ?? null,
    certifications: certifications.map((c) => {
      const mine = standings(p.id, c.id);
      const award = awardView(awards, p.id, c.id, today(actor));
      return {
        id: c.id,
        name: c.name,
        award: award && { ...award, awardedBy: names.get(award.awardedBy) ?? null },
        readyForReview: allProofsComplete(mine) && award?.status !== "ACTIVE" && award?.status !== "SUSPENDED",
        competencies: mine.map((s) => ({
          ...competencyView(s),
          proof: s.signoffs.map((r) => ({
            evidenceId: r.evidenceId,
            observedOn: r.observedOn,
            jobRef: r.jobRef,
            decision: r.decision,
            note: r.note,
            signedBy: names.get(r.signerId) ?? null,
          })),
        })),
      };
    }),
  }));
}

export async function getTeam(actor: CareerActor) {
  const granted = await db.select({ certificationId: careerSignoffAuthority.certificationId })
    .from(careerSignoffAuthority)
    .where(and(eq(careerSignoffAuthority.membershipId, actor.member.id), isNull(careerSignoffAuthority.revokedAt)));
  const canSign = (await approvedCertifications(actor)).filter((c) => granted.some((g) => g.certificationId === c.id));
  const canSignIds = canSign.map((c) => c.id);
  const competencies = canSignIds.length === 0 ? [] : await db.select().from(careerCompetencies)
    .where(and(inArray(careerCompetencies.certificationId, canSignIds), eq(careerCompetencies.needsField, true)))
    .orderBy(asc(careerCompetencies.sortOrder));
  const checklists = competencies.length === 0 ? [] : await db.select().from(careerAssessments)
    .where(and(
      inArray(careerAssessments.competencyId, competencies.map((c) => c.id)),
      eq(careerAssessments.kind, "FIELD_CHECKLIST"),
      eq(careerAssessments.status, "APPROVED"),
    ));
  return {
    today: today(actor),
    people: await peopleView(actor),
    canSign: competencies.map((c) => ({
      competencyId: c.id,
      name: c.name,
      certification: canSign.find((cert) => cert.id === c.certificationId)?.name,
      standard: c.standardText,
      checklist: checklists.find((a) => a.competencyId === c.id)?.content.checklist ?? [],
    })),
  };
}

export async function getReviewQueue(actor: CareerActor) {
  return (await peopleView(actor)).flatMap((p) =>
    p.certifications.filter((c) => c.readyForReview).map((c) => ({
      membershipId: p.membershipId,
      name: p.name,
      isSelf: p.isSelf,
      certificationId: c.id,
      certification: c.name,
      competencies: c.competencies,
    })));
}

export async function getOverview(actor: CareerActor) {
  const rows = (await peopleView(actor)).filter((p) => p.isEmployee)
    .flatMap((p) => p.certifications.map((c) => ({ person: p, certification: c })));
  const base = ({ person, certification }: (typeof rows)[number]) => ({
    membershipId: person.membershipId,
    name: person.name,
    level: person.level,
    certificationId: certification.id,
    certification: certification.name,
  });
  const notCertified = rows.filter((r) => r.certification.award?.status !== "ACTIVE");
  return {
    certified: rows.filter((r) => r.certification.award?.status === "ACTIVE").map((r) => ({
      ...base(r),
      award: r.certification.award,
      competencies: r.certification.competencies,
    })),
    // "Close" means at least one skill fully proven, or everything proven and waiting for review.
    close: notCertified.filter((r) => r.certification.competencies.some((c) => c.complete)).map((r) => ({
      ...base(r),
      readyForReview: r.certification.readyForReview,
      skillsComplete: r.certification.competencies.filter((c) => c.complete).length,
      skillsTotal: r.certification.competencies.length,
      left: r.certification.competencies.filter((c) => !c.complete).map((c) => ({ skill: c.name, left: c.left })),
    })),
    // The checks are done and only a person watching the work is missing.
    pendingSignoffs: notCertified.flatMap((r) => r.certification.competencies
      .filter((c) => (c.knowledge.state === "COMPLETE" || c.knowledge.state === "NOT_NEEDED") &&
        c.field.state !== "COMPLETE" && c.field.state !== "NOT_NEEDED")
      .map((c) => ({ ...base(r), skill: c.name, signoffs: c.field.signoffs }))),
  };
}

// ---- Sign-offs, voids and awards ----

export interface SignoffInput {
  membershipId: string;
  competencyId: string;
  observedOn: string;
  jobRef: string;
  decision: CareerSignoffDecision;
  note?: string;
  clientKey: string;
}

/** The sign-off already saved under this key, or undefined. Refuses a key reused for a different form. */
async function findSavedSignoff(q: Queryable, actor: CareerActor, input: SignoffInput) {
  const [saved] = await q.select({ evidence: careerEvidence, signoff: careerSignoffs })
    .from(careerEvidence)
    .leftJoin(careerSignoffs, eq(careerSignoffs.evidenceId, careerEvidence.id))
    .where(eq(careerEvidence.clientKey, input.clientKey));
  if (!saved) return undefined;
  const { evidence, signoff } = saved;
  const same = signoff?.signerMembershipId === actor.member.id &&
    signoff.decision === input.decision &&
    evidence.membershipId === input.membershipId &&
    evidence.competencyId === input.competencyId &&
    evidence.observedOn === input.observedOn &&
    evidence.jobRef === input.jobRef &&
    evidence.note === (input.note ?? null);
  if (!same) throw new CareerError(409, "That submission key was already used for something else");
  return { duplicate: true, evidenceId: evidence.id };
}

const sayDecision = (decision: CareerSignoffDecision | null | undefined) =>
  decision === "NOT_YET" ? "Not yet" : "Meets standard";

/**
 * The live field sign-off already saved for this person, skill, day and job, or
 * undefined. A new form has a new key, so the key alone cannot catch a manager
 * filling in the same sign-off again. Voided rows do not count.
 */
async function findRecordedSignoff(q: Queryable, input: SignoffInput) {
  const [row] = await q.select({ evidence: careerEvidence, signoff: careerSignoffs })
    .from(careerEvidence)
    .leftJoin(careerSignoffs, eq(careerSignoffs.evidenceId, careerEvidence.id))
    .where(and(
      eq(careerEvidence.kind, "FIELD"),
      eq(careerEvidence.membershipId, input.membershipId),
      eq(careerEvidence.competencyId, input.competencyId),
      eq(careerEvidence.observedOn, input.observedOn),
      eq(careerEvidence.jobRef, input.jobRef),
      isNull(careerEvidence.voidedAt),
    ));
  if (!row) return undefined;
  const recorded = row.signoff?.decision ?? (row.evidence.result === "NOT_YET" ? "NOT_YET" : "MEETS_STANDARD");
  const message = recorded === input.decision
    ? `Already recorded: this sign-off (job ${input.jobRef} on ${input.observedOn}, ${sayDecision(recorded)}) was saved before, so nothing new was added.`
    : `Already recorded: job ${input.jobRef} on ${input.observedOn} was already signed off as ${sayDecision(recorded)}. Nothing new was added. If that record is wrong, void it first and then record this one.`;
  return {
    duplicate: true,
    alreadyRecorded: true,
    evidenceId: row.evidence.id,
    recordedDecision: recorded,
    message,
  };
}

export async function recordSignoff(actor: CareerActor, input: SignoffInput) {
  if (input.membershipId === actor.member.id) {
    throw new CareerError(403, "You cannot sign off on your own work");
  }
  // First, so a form resent from the iPad still gets its receipt later on.
  const saved = await findSavedSignoff(db, actor, input);
  if (saved) return saved;

  const person = await findVisiblePerson(actor, input.membershipId);
  const competency = await findApprovedCompetency(actor, input.competencyId);
  const [authority] = await db.select().from(careerSignoffAuthority).where(and(
    eq(careerSignoffAuthority.membershipId, actor.member.id),
    eq(careerSignoffAuthority.certificationId, competency.certificationId),
    isNull(careerSignoffAuthority.revokedAt),
  ));
  if (!authority) {
    throw new CareerError(403, "You are not approved to sign off on this certification");
  }
  if (input.observedOn > today(actor)) {
    throw new CareerError(400, "The date you watched the work cannot be in the future");
  }
  const [checklist] = await db.select().from(careerAssessments).where(and(
    eq(careerAssessments.competencyId, competency.id),
    eq(careerAssessments.kind, "FIELD_CHECKLIST"),
    eq(careerAssessments.status, "APPROVED"),
  )).orderBy(desc(careerAssessments.version)).limit(1);

  return db.transaction(async (tx) => {
    await lockMember(tx, person.id);
    // Checked after the lock, so two copies sent at once are handled one after the other.
    const recorded = await findRecordedSignoff(tx, input);
    if (recorded) return recorded;
    const [created] = await tx.insert(careerEvidence).values({
      membershipId: person.id,
      competencyId: competency.id,
      assessmentId: checklist?.id,
      assessmentVersion: checklist?.version,
      kind: "FIELD",
      result: input.decision === "MEETS_STANDARD" ? "PASS" : "NOT_YET",
      observedOn: input.observedOn,
      jobRef: input.jobRef,
      note: input.note,
      clientKey: input.clientKey,
    }).onConflictDoNothing({ target: careerEvidence.clientKey }).returning();
    if (!created) return (await findSavedSignoff(tx, actor, input))!;

    const [signoff] = await tx.insert(careerSignoffs).values({
      evidenceId: created.id, signerMembershipId: actor.member.id, decision: input.decision,
    }).returning();
    await audit(tx, actor, "SIGNOFF_RECORDED", "career_signoffs", signoff.id);
    await saveProgress(tx, person.id, competency);
    return { duplicate: false, evidenceId: created.id };
  });
}

export async function voidEvidence(actor: CareerActor, evidenceId: string, reason: string) {
  const [row] = await db
    .select({ evidence: careerEvidence, competency: careerCompetencies, signerId: careerSignoffs.signerMembershipId })
    .from(careerEvidence)
    .innerJoin(careerMemberships, eq(careerEvidence.membershipId, careerMemberships.id))
    .innerJoin(careerCompetencies, eq(careerEvidence.competencyId, careerCompetencies.id))
    .leftJoin(careerSignoffs, eq(careerSignoffs.evidenceId, careerEvidence.id))
    .where(and(eq(careerEvidence.id, evidenceId), eq(careerMemberships.companyId, actor.company.id)));
  if (!row) throw new CareerError(404, "That record was not found");
  const { evidence, competency, signerId } = row;
  if (evidence.membershipId === actor.member.id) {
    throw new CareerError(403, "You cannot void your own record");
  }
  if (!hasRole(actor.member, "APPROVER", "OWNER") && signerId !== actor.member.id) {
    throw new CareerError(403, "Only the person who signed, an approver or an owner can void this");
  }

  return db.transaction(async (tx) => {
    await lockMember(tx, evidence.membershipId);
    const [voided] = await tx.update(careerEvidence)
      .set({ voidedAt: new Date(), voidedBy: actor.member.id, voidReason: reason })
      .where(and(eq(careerEvidence.id, evidence.id), isNull(careerEvidence.voidedAt)))
      .returning();
    if (!voided) throw new CareerError(409, "That record is already void");
    await audit(tx, actor, "EVIDENCE_VOIDED", "career_evidence", voided.id);
    await saveProgress(tx, evidence.membershipId, competency);

    // People award and people suspend, so an existing award is flagged, not changed.
    const awards = await loadAwards(tx, [evidence.membershipId]);
    const hasActiveAward = awards.some(
      (a) => a.certificationId === competency.certificationId && isCurrent(a, today(actor)),
    );
    return { evidenceId: voided.id, activeAwardNeedsReview: hasActiveAward };
  });
}

export async function awardCertification(
  actor: CareerActor,
  input: { membershipId: string; certificationId: string },
) {
  if (input.membershipId === actor.member.id) {
    throw new CareerError(403, "You cannot award a certification to yourself");
  }
  const person = await findVisiblePerson(actor, input.membershipId);
  const certification = (await approvedCertifications(actor)).find((c) => c.id === input.certificationId);
  if (!certification) throw new CareerError(404, "That certification was not found");

  return db.transaction(async (tx) => {
    await lockMember(tx, person.id);
    const onDate = today(actor);
    const existing = (await loadAwards(tx, [person.id])).filter((a) => a.certificationId === certification.id);
    if (existing.some((a) => isCurrent(a, onDate))) {
      throw new CareerError(409, "They already hold this certification");
    }
    if (existing.some((a) => a.status === "SUSPENDED")) {
      throw new CareerError(409, "This certification is suspended. Resolve that first");
    }
    const standings = await loadStandings(tx, [person.id], [certification.id]);
    if (!allProofsComplete(standings(person.id, certification.id))) {
      throw new CareerError(409, "Not ready yet. Checks and field sign-offs must both be complete for every skill");
    }

    // Anything still marked active at this point has passed its expiry date.
    await tx.update(careerAwards).set({ status: "EXPIRED" }).where(and(
      eq(careerAwards.membershipId, person.id),
      eq(careerAwards.certificationId, certification.id),
      eq(careerAwards.status, "ACTIVE"),
    ));
    const [award] = await tx.insert(careerAwards).values({
      membershipId: person.id,
      certificationId: certification.id,
      certificationVersion: certification.version,
      awardedBy: actor.member.id,
      awardedOn: onDate,
      expiresOn: certification.validMonths ? addMonths(onDate, certification.validMonths) : null,
    }).returning();
    await audit(tx, actor, "CERTIFICATION_AWARDED", "career_awards", award.id);
    return { id: award.id, awardedOn: award.awardedOn, expiresOn: award.expiresOn, status: award.status };
  });
}

// ---- Pay steps: labels only, off unless the company turns them on ----

function requirePaySteps(actor: CareerActor) {
  if (!actor.company.payStepsEnabled) throw new CareerError(403, "Pay steps are off");
}

export async function listPaySteps(actor: CareerActor) {
  requirePaySteps(actor);
  return db.select({
    id: careerPaySteps.id, label: careerPaySteps.label, conditionsNote: careerPaySteps.conditionsNote,
  }).from(careerPaySteps)
    .where(eq(careerPaySteps.companyId, actor.company.id))
    .orderBy(asc(careerPaySteps.sortOrder), asc(careerPaySteps.createdAt));
}

export async function createPayStep(actor: CareerActor, input: { label: string; conditionsNote?: string }) {
  requirePaySteps(actor);
  return db.transaction(async (tx) => {
    const [step] = await tx.insert(careerPaySteps)
      .values({ companyId: actor.company.id, label: input.label, conditionsNote: input.conditionsNote })
      .returning();
    await audit(tx, actor, "PAY_STEP_CREATED", "career_pay_steps", step.id);
    return { id: step.id, label: step.label, conditionsNote: step.conditionsNote };
  });
}
