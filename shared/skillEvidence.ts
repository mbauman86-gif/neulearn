/** What a parent sees about one skill. Built only from stored rows. */

export type SkillVerdict = "not_started" | "learning" | "practicing" | "mastered" | "no_verdict";

export const VERDICT_LABEL: Record<SkillVerdict, string> = {
  not_started: "Not started",
  learning: "Learning",
  practicing: "Practicing",
  mastered: "Mastered",
  no_verdict: "No verdict yet",
};

export interface SkillSummary {
  id: string;
  name: string;
  kidName: string | null;
  subject: string;
  verdict: SkillVerdict;
  lessons: number;
  lastPracticedAt: string | null;
}

export interface SkillList {
  childName: string;
  skills: SkillSummary[];
}

export interface RuleCheck {
  label: string;
  have: string;
  need: string;
  met: boolean;
  help?: string;
}

export interface SkillRule {
  heading: string;
  checks: RuleCheck[];
  notes: string[];
}

export interface AnswerRound {
  tries: number;
  firstAnswer: string;
  firstRight: boolean;
  gotIt: boolean;
  skipped: boolean;
  /** Round 6: this answer was given while a parent was viewing as the child, so it is not scored. */
  byParent?: boolean;
}

export interface QuestionEvidence {
  questionId: string;
  prompt: string | null;
  correctAnswer: string;
  rounds: AnswerRound[];
  /** Round 6: a drag activity. */
  handsOn?: boolean;
}

export interface LessonEvidence {
  id: string;
  at: string;
  finished: boolean;
  isCheck: boolean;
  difficulty: string;
  questions: QuestionEvidence[];
  firstTryRight: number;
  firstTryTotal: number;
  answers: number;
}

export interface EvidenceDay {
  day: string;
  firstTryRight: number;
  firstTryTotal: number;
  finishedLessons: number;
  finishedRight: number;
}

export interface EvidenceBreakdown {
  finishedLessons: number;
  finishedRight: number;
  laterAnswers: number;
  parentAnswers: number;
  levelTotal: number;
  levelRight: number;
  levelDays: number;
  days: EvidenceDay[];
}

export interface SkillEvidence extends SkillSummary {
  breakdown?: EvidenceBreakdown;
  childName: string;
  description: string | null;
  sentence: string;
  rule: SkillRule;
  totals: { lessons: number; questions: number; answers: number; firstTryRight: number; firstTryTotal: number };
  history: LessonEvidence[];
}
