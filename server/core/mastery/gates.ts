/**
 * Mastery gates as pure functions: no database, no clock, no session.
 *
 * Same idea as progressionEngine.updateChildMastery (volume alone never
 * promotes), but configurable, and with two gates that are never blended:
 * knowing it (checks) and doing it (a qualified person watched).
 *
 * Every list of attempts must be in the order they happened. Voided evidence
 * must be left out by the caller.
 */

export interface KnowledgeAttempt {
  /** YYYY-MM-DD the work happened, not the date the row was saved. */
  readonly observedOn: string;
  readonly itemsIssued: number;
  readonly itemsCorrect: number;
  readonly passed: boolean;
  readonly contextTag?: string | null;
}

export interface KnowledgeBar {
  readonly minRate: number;
  /** Rate is measured over this many most recent attempts. null means lifetime. */
  readonly windowSize: number | null;
  readonly minAttempts: number;
  readonly minContexts: number;
  readonly minDays: number;
  /** true: only passed attempts add a situation or a day. */
  readonly countPassedOnly: boolean;
}

export interface KnowledgeGateConfig extends KnowledgeBar {
  readonly recheckAfterDays: number;
}

export interface FieldSignoff {
  readonly observedOn: string;
  readonly jobRef: string | null;
  readonly decision: "MEETS_STANDARD" | "NOT_YET";
  readonly signerId: string;
  /** Did the signer hold authority for this certification when they signed? */
  readonly signerHadAuthority: boolean;
}

export interface FieldGateConfig {
  readonly minSignoffs: number;
  readonly minJobs: number;
  readonly minDays: number;
}

// Starting gates from the design (assumption A7). The approver sets the real ones.
export const CAREER_KNOWLEDGE_GATE: KnowledgeGateConfig = {
  minRate: 0.8,
  windowSize: 10,
  minAttempts: 5,
  minContexts: 3,
  minDays: 2,
  countPassedOnly: true,
  recheckAfterDays: 7,
};

export const CAREER_FIELD_GATE: FieldGateConfig = {
  minSignoffs: 2,
  minJobs: 2,
  minDays: 2,
};

/** Divides by questions issued, so skipped questions count as wrong. */
export function scoreRate(itemsCorrect: number, itemsIssued: number): number {
  return itemsIssued > 0 ? itemsCorrect / itemsIssued : 0;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

function distinct(values: Array<string | null | undefined>): string[] {
  return Array.from(new Set(values.filter((v): v is string => !!v)));
}

export interface BarSummary {
  readonly met: boolean;
  readonly rate: number;
  readonly attempts: number;
  readonly contexts: string[];
  readonly days: string[];
}

export function measureBar(attempts: readonly KnowledgeAttempt[], bar: KnowledgeBar): BarSummary {
  const recent = bar.windowSize === null ? attempts : attempts.slice(-bar.windowSize);
  const rate = scoreRate(
    recent.reduce((sum, a) => sum + a.itemsCorrect, 0),
    recent.reduce((sum, a) => sum + a.itemsIssued, 0),
  );
  const counted = bar.countPassedOnly ? attempts.filter((a) => a.passed) : attempts;
  const contexts = distinct(counted.map((a) => a.contextTag));
  const days = distinct(counted.map((a) => a.observedOn));
  return {
    met:
      rate >= bar.minRate &&
      attempts.length >= bar.minAttempts &&
      contexts.length >= bar.minContexts &&
      days.length >= bar.minDays,
    rate,
    attempts: attempts.length,
    contexts,
    days,
  };
}

export interface KnowledgeGateResult extends BarSummary {
  /** Bar met now, and a later recheck was passed. `barMet` is the bar alone. */
  readonly met: boolean;
  readonly barMet: boolean;
  readonly firstReadyOn: string | null;
  readonly recheckPassedOn: string | null;
}

export function evaluateKnowledgeGate(
  attempts: readonly KnowledgeAttempt[],
  config: KnowledgeGateConfig = CAREER_KNOWLEDGE_GATE,
): KnowledgeGateResult {
  const now = measureBar(attempts, config);
  const firstReadyIndex = attempts.findIndex((_, i) => measureBar(attempts.slice(0, i + 1), config).met);
  const firstReadyOn = firstReadyIndex >= 0 ? attempts[firstReadyIndex].observedOn : null;
  const recheck = firstReadyOn === null
    ? undefined
    : attempts.slice(firstReadyIndex + 1).find(
        (a) => a.passed && daysBetween(firstReadyOn, a.observedOn) >= config.recheckAfterDays,
      );
  return {
    ...now,
    met: now.met && !!recheck,
    barMet: now.met,
    firstReadyOn,
    recheckPassedOn: recheck?.observedOn ?? null,
  };
}

export interface FieldGateResult {
  readonly met: boolean;
  readonly signoffs: number;
  readonly jobs: string[];
  readonly days: string[];
}

export function evaluateFieldGate(
  personId: string,
  signoffs: readonly FieldSignoff[],
  config: FieldGateConfig = CAREER_FIELD_GATE,
): FieldGateResult {
  const counted = signoffs.filter(
    (s) => s.decision === "MEETS_STANDARD" && s.signerHadAuthority && s.signerId !== personId && !!s.jobRef,
  );
  const jobs = distinct(counted.map((s) => s.jobRef));
  const days = distinct(counted.map((s) => s.observedOn));
  return {
    met: counted.length >= config.minSignoffs && jobs.length >= config.minJobs && days.length >= config.minDays,
    signoffs: counted.length,
    jobs,
    days,
  };
}

// ---------------------------------------------------------------------------
// The kids' rules, expressed with the same measureBar. Nothing in the app calls
// this yet. It exists to prove the shared bar agrees with updateChildMastery
// before anyone considers moving the kids' engine onto it.
// ---------------------------------------------------------------------------

const KIDS_LIFETIME = { windowSize: null, countPassedOnly: false } as const;

export const KIDS_PROFICIENT_BAR: KnowledgeBar = {
  ...KIDS_LIFETIME, minRate: 0.8, minAttempts: 5, minContexts: 3, minDays: 2,
};
export const KIDS_FLUENT_BAR: KnowledgeBar = {
  ...KIDS_LIFETIME, minRate: 0.9, minAttempts: 7, minContexts: 4, minDays: 4,
};
export const KIDS_TRANSFER_BAR: KnowledgeBar = {
  ...KIDS_LIFETIME, minRate: 0.95, minAttempts: 10, minContexts: 5, minDays: 7,
};

export type KidsMasteryLevel = "NOT_STARTED" | "DEVELOPING" | "PROFICIENT" | "FLUENT" | "TRANSFER";

export function kidsMasteryLevel(
  history: ReadonlyArray<{ at: Date; isCorrect: boolean; contextTag?: string }>,
): KidsMasteryLevel {
  const attempts: KnowledgeAttempt[] = history.map((h) => ({
    observedOn: h.at.toISOString().split("T")[0],
    itemsIssued: 1,
    itemsCorrect: h.isCorrect ? 1 : 0,
    passed: h.isCorrect,
    contextTag: h.contextTag,
  }));

  let level: KidsMasteryLevel = "NOT_STARTED";
  let proficientAt: Date | null = null;
  let fluentAt: Date | null = null;
  const fullDays = (since: Date | null, at: Date) =>
    since ? Math.floor((at.getTime() - since.getTime()) / 86400000) : 0;

  history.forEach(({ at }, i) => {
    const soFar = attempts.slice(0, i + 1);
    const previous = level;
    if (previous === "FLUENT" && measureBar(soFar, KIDS_TRANSFER_BAR).met && fullDays(fluentAt, at) >= 7) {
      level = "TRANSFER";
    } else if (previous === "PROFICIENT" && measureBar(soFar, KIDS_FLUENT_BAR).met && fullDays(proficientAt, at) >= 3) {
      level = "FLUENT";
      fluentAt = at;
    } else if (previous === "DEVELOPING" && measureBar(soFar, KIDS_PROFICIENT_BAR).met) {
      level = "PROFICIENT";
      proficientAt = at;
    } else if (previous === "NOT_STARTED") {
      level = "DEVELOPING";
    }
  });
  return level;
}
