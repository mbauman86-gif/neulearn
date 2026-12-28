import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import {
  careerCompetencies,
  careerCompetencyProgress,
  careerEvidence,
  careerSignoffAuthority,
  careerSignoffs,
  type CareerCompetency,
  type CareerSignoffDecision,
} from "@shared/careerSchema";
import {
  CAREER_FIELD_GATE,
  CAREER_KNOWLEDGE_GATE,
  evaluateFieldGate,
  evaluateKnowledgeGate,
  type FieldGateConfig,
  type FieldGateResult,
  type KnowledgeGateConfig,
  type KnowledgeGateResult,
} from "../../core/mastery/gates";

/** The shared database handle or an open transaction. */
export type Queryable = PgDatabase<any, any, any>;

export interface SignoffRecord {
  evidenceId: string;
  observedOn: string;
  jobRef: string | null;
  decision: CareerSignoffDecision;
  note: string | null;
  signerId: string;
  signerHadAuthority: boolean;
}

export interface CompetencyStanding {
  competency: CareerCompetency;
  knowledge: KnowledgeGateResult;
  field: FieldGateResult;
  knowledgeState: "NOT_NEEDED" | "NOT_STARTED" | "IN_PROGRESS" | "RECHECK_NEEDED" | "COMPLETE";
  fieldState: "NOT_NEEDED" | "NOT_STARTED" | "IN_PROGRESS" | "COMPLETE";
  needsRefresher: boolean;
  signoffs: SignoffRecord[];
  complete: boolean;
  /** Plain-language steps still to do. Empty when complete. */
  left: string[];
}

export function knowledgeConfig(competency: CareerCompetency): KnowledgeGateConfig {
  return { ...CAREER_KNOWLEDGE_GATE, ...competency.gateConfig?.knowledge };
}

function fieldConfig(competency: CareerCompetency): FieldGateConfig {
  return { ...CAREER_FIELD_GATE, ...competency.gateConfig?.field };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().split("T")[0];
}

function knowledgeLeft(result: KnowledgeGateResult, config: KnowledgeGateConfig): string[] {
  if (result.met) return [];
  if (result.barMet && result.firstReadyOn) {
    return [`Pass one more check on or after ${addDays(result.firstReadyOn, config.recheckAfterDays)}`];
  }
  const left: string[] = [];
  const attempts = config.minAttempts - result.attempts;
  const contexts = config.minContexts - result.contexts.length;
  const days = config.minDays - result.days.length;
  if (attempts > 0) left.push(`Take ${plural(attempts, "more check")}`);
  if (contexts > 0) left.push(`Pass checks in ${plural(contexts, "more job situation")}`);
  if (days > 0) left.push(`Pass checks on ${plural(days, "more day")}`);
  if (result.attempts > 0 && result.rate < config.minRate) {
    left.push(`Bring your recent check score up to ${Math.round(config.minRate * 100)}% (now ${Math.floor(result.rate * 100)}%)`);
  }
  return left;
}

function fieldLeft(result: FieldGateResult, config: FieldGateConfig): string[] {
  if (result.met) return [];
  const jobs = Math.max(0, config.minJobs - result.jobs.length);
  const days = Math.max(0, config.minDays - result.days.length);
  const needed = Math.max(config.minSignoffs - result.signoffs, jobs, days);
  if (result.signoffs === 0) {
    return [`Get ${plural(needed, "field sign-off")} on different jobs and days`];
  }
  const where = [jobs > 0 && "job", days > 0 && "day"].filter(Boolean).join(" and ");
  return [`Get ${plural(needed, "more field sign-off")}${where ? ` on a different ${where}` : ""}`];
}

/**
 * Works out where people stand, always from evidence. Voided evidence is left
 * out here, which is the only place that decides what counts.
 */
export async function loadStandings(
  q: Queryable,
  membershipIds: string[],
  certificationIds: string[],
): Promise<(membershipId: string, certificationId: string) => CompetencyStanding[]> {
  if (membershipIds.length === 0 || certificationIds.length === 0) return () => [];

  const competencies: CareerCompetency[] = await q.select().from(careerCompetencies)
    .where(inArray(careerCompetencies.certificationId, certificationIds))
    .orderBy(asc(careerCompetencies.sortOrder), asc(careerCompetencies.id));
  if (competencies.length === 0) return () => [];

  const evidence = await q
    .select({ evidence: careerEvidence, signoff: careerSignoffs })
    .from(careerEvidence)
    .leftJoin(careerSignoffs, eq(careerSignoffs.evidenceId, careerEvidence.id))
    .where(and(
      inArray(careerEvidence.membershipId, membershipIds),
      inArray(careerEvidence.competencyId, competencies.map((c) => c.id)),
      isNull(careerEvidence.voidedAt),
    ))
    .orderBy(asc(careerEvidence.observedOn), asc(careerEvidence.createdAt));

  const authority = await q.select().from(careerSignoffAuthority)
    .where(inArray(careerSignoffAuthority.certificationId, certificationIds));

  const hadAuthority = (signerId: string, certificationId: string, signedAt: Date) =>
    authority.some((a) =>
      a.membershipId === signerId &&
      a.certificationId === certificationId &&
      a.createdAt <= signedAt &&
      (a.revokedAt === null || a.revokedAt > signedAt));

  const standingFor = (membershipId: string, competency: CareerCompetency): CompetencyStanding => {
    const rows = evidence.filter(
      (r) => r.evidence.membershipId === membershipId && r.evidence.competencyId === competency.id,
    );
    const signoffs: SignoffRecord[] = rows.flatMap(({ evidence: e, signoff: s }) =>
      e.kind === "FIELD" && s
        ? [{
            evidenceId: e.id,
            observedOn: e.observedOn,
            jobRef: e.jobRef,
            decision: s.decision,
            note: e.note,
            signerId: s.signerMembershipId,
            signerHadAuthority: hadAuthority(s.signerMembershipId, competency.certificationId, s.signedAt),
          }]
        : []);
    const kConfig = knowledgeConfig(competency);
    const fConfig = fieldConfig(competency);
    const knowledge = evaluateKnowledgeGate(
      rows.filter((r) => r.evidence.kind === "KNOWLEDGE").map(({ evidence: e }) => ({
        observedOn: e.observedOn,
        itemsIssued: e.itemsIssued ?? 0,
        itemsCorrect: e.itemsCorrect ?? 0,
        passed: e.result === "PASS",
        contextTag: e.contextTag,
      })),
      kConfig,
    );
    const field = evaluateFieldGate(membershipId, signoffs, fConfig);
    const { needsKnowledge, needsField } = competency;
    return {
      competency,
      knowledge,
      field,
      knowledgeState: !needsKnowledge ? "NOT_NEEDED"
        : knowledge.met ? "COMPLETE"
        : knowledge.barMet ? "RECHECK_NEEDED"
        : knowledge.attempts > 0 ? "IN_PROGRESS" : "NOT_STARTED",
      fieldState: !needsField ? "NOT_NEEDED"
        : field.met ? "COMPLETE"
        : signoffs.length > 0 ? "IN_PROGRESS" : "NOT_STARTED",
      needsRefresher: needsKnowledge && knowledge.firstReadyOn !== null && !knowledge.barMet,
      signoffs,
      // A competency that asks for no proof at all is a setup mistake, not a pass.
      complete: (needsKnowledge || needsField) &&
        (!needsKnowledge || knowledge.met) &&
        (!needsField || field.met),
      left: [
        ...(needsKnowledge ? knowledgeLeft(knowledge, kConfig) : []),
        ...(needsField ? fieldLeft(field, fConfig) : []),
      ],
    };
  };

  return (membershipId, certificationId) =>
    competencies
      .filter((c) => c.certificationId === certificationId)
      .map((c) => standingFor(membershipId, c));
}

export function allProofsComplete(standings: CompetencyStanding[]): boolean {
  return standings.length > 0 && standings.every((s) => s.complete);
}

/** Rewrites the saved snapshot for one person and competency. */
export async function saveProgress(q: Queryable, membershipId: string, competency: CareerCompetency) {
  const standings = await loadStandings(q, [membershipId], [competency.certificationId]);
  const standing = standings(membershipId, competency.certificationId)
    .find((s) => s.competency.id === competency.id);
  if (!standing) return;
  const snapshot = {
    knowledgeState: standing.knowledgeState,
    fieldState: standing.fieldState,
    contextsSeen: standing.knowledge.contexts,
    distinctDays: standing.knowledge.days.length,
    firstReadyAt: standing.knowledge.firstReadyOn,
    needsRefresher: standing.needsRefresher,
    updatedAt: new Date(),
  };
  await q.insert(careerCompetencyProgress)
    .values({ membershipId, competencyId: competency.id, ...snapshot })
    .onConflictDoUpdate({
      target: [careerCompetencyProgress.membershipId, careerCompetencyProgress.competencyId],
      set: snapshot,
    });
}
