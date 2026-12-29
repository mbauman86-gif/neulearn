import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, json, boolean, index, uniqueIndex } from "drizzle-orm/pg-core";
import { users } from "./schema";

// ============================================
// CAREER CERTIFICATION LADDER (Smoke Alert pilot)
// ============================================
// Adults get their own tables: no employee is ever stored as a child. Dead
// behind CAREER_LADDER_ENABLED (server/modules/career/routes.ts). Listed in
// drizzle.config.ts next to schema.ts, so schema.ts itself is unchanged.
//
// Evidence and sign-offs are never edited. Mistakes are voided with a reason,
// and progress can always be rebuilt from evidence.

export type CareerAccessRole = "EMPLOYEE" | "MANAGER" | "APPROVER" | "OWNER" | "PAY_ADMIN";
export type CareerSignoffDecision = "MEETS_STANDARD" | "NOT_YET";
export type CareerEvidenceResult = "PASS" | "NOT_YET";

export type CareerCheckQuestion = {
  id: string;
  prompt: string;
  options: Array<{ id: string; text: string }>;
  correctOptionId: string; // never sent to the client
};

export type CareerAssessmentContent = {
  title: string;
  questions?: CareerCheckQuestion[]; // PRACTICE, CHECK
  checklist?: string[]; // FIELD_CHECKLIST
};

// Per competency overrides for the default gates in server/core/mastery/gates.ts.
export type CareerGateOverrides = {
  knowledge?: {
    minRate?: number;
    windowSize?: number;
    minAttempts?: number;
    minContexts?: number;
    minDays?: number;
    recheckAfterDays?: number;
  };
  field?: { minSignoffs?: number; minJobs?: number; minDays?: number };
};

const id = () => varchar("id").primaryKey().default(sql`gen_random_uuid()`);
// With time zone, unlike the older tables: career dates are read in the
// company's timezone, so the stored instant has to be exact.
const instant = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => instant("created_at").notNull().defaultNow();

export const careerCompanies = pgTable("career_companies", {
  id: id(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("America/New_York"),
  faithContentEnabled: boolean("faith_content_enabled").notNull().default(false),
  payStepsEnabled: boolean("pay_steps_enabled").notNull().default(false),
  createdAt: createdAt(),
});

export const careerMemberships = pgTable("career_memberships", {
  id: id(),
  companyId: varchar("company_id").notNull().references(() => careerCompanies.id),
  userId: varchar("user_id").notNull().references(() => users.id),
  displayName: text("display_name").notNull(),
  accessRoles: json("access_roles").$type<CareerAccessRole[]>().notNull(),
  managerMembershipId: varchar("manager_membership_id"),
  locationLabel: text("location_label"),
  status: text("status").notNull().default("ACTIVE"), // ACTIVE | INACTIVE
  createdAt: createdAt(),
}, (table) => ({
  // One company per login for the pilot, so a session never has to guess.
  userIdx: uniqueIndex("career_memberships_user_idx").on(table.userId),
  companyIdx: index("career_memberships_company_idx").on(table.companyId),
}));

export const careerRoles = pgTable("career_roles", {
  id: id(),
  companyId: varchar("company_id").notNull().references(() => careerCompanies.id),
  name: text("name").notNull(),
  description: text("description"),
  status: text("status").notNull().default("DRAFT"), // DRAFT | APPROVED | RETIRED
  createdAt: createdAt(),
});

export const careerLevels = pgTable("career_levels", {
  id: id(),
  roleId: varchar("role_id").notNull().references(() => careerRoles.id),
  name: text("name").notNull(),
  rankOrder: integer("rank_order").notNull(), // 1 is the entry level
  summary: text("summary"),
  createdAt: createdAt(),
}, (table) => ({
  rankIdx: uniqueIndex("career_levels_role_rank_idx").on(table.roleId, table.rankOrder),
}));

export const careerLevelAssignments = pgTable("career_level_assignments", {
  id: id(),
  membershipId: varchar("membership_id").notNull().references(() => careerMemberships.id),
  levelId: varchar("level_id").notNull().references(() => careerLevels.id),
  assignedBy: varchar("assigned_by").references(() => careerMemberships.id),
  startedOn: text("started_on").notNull(), // YYYY-MM-DD
  endedOn: text("ended_on"),
  createdAt: createdAt(),
}, (table) => ({
  currentIdx: uniqueIndex("career_level_assignments_current_idx")
    .on(table.membershipId).where(sql`${table.endedOn} is null`),
}));

export const careerCertifications = pgTable("career_certifications", {
  id: id(),
  companyId: varchar("company_id").notNull().references(() => careerCompanies.id),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("INTERNAL"), // INTERNAL | EXTERNAL (recorded only, never issued here)
  issuerName: text("issuer_name"),
  validMonths: integer("valid_months"),
  version: integer("version").notNull().default(1),
  sopRef: text("sop_ref"),
  status: text("status").notNull().default("DRAFT"), // DRAFT | IN_REVIEW | APPROVED | RETIRED
  approvedBy: varchar("approved_by").references(() => careerMemberships.id),
  approvedAt: instant("approved_at"),
  createdAt: createdAt(),
});

export const careerLevelCertifications = pgTable("career_level_certifications", {
  id: id(),
  levelId: varchar("level_id").notNull().references(() => careerLevels.id),
  certificationId: varchar("certification_id").notNull().references(() => careerCertifications.id),
  required: boolean("required").notNull().default(true),
  createdAt: createdAt(),
}, (table) => ({
  pairIdx: uniqueIndex("career_level_certifications_pair_idx").on(table.levelId, table.certificationId),
}));

export const careerCompetencies = pgTable("career_competencies", {
  id: id(),
  certificationId: varchar("certification_id").notNull().references(() => careerCertifications.id),
  name: text("name").notNull(),
  standardText: text("standard_text").notNull(),
  needsKnowledge: boolean("needs_knowledge").notNull().default(true),
  needsField: boolean("needs_field").notNull().default(true),
  gateConfig: json("gate_config").$type<CareerGateOverrides>(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});

export const careerAssessments = pgTable("career_assessments", {
  id: id(),
  competencyId: varchar("competency_id").notNull().references(() => careerCompetencies.id),
  kind: text("kind").notNull(), // PRACTICE | CHECK | FIELD_CHECKLIST
  content: json("content").$type<CareerAssessmentContent>().notNull(),
  contextTag: text("context_tag"), // the job situation, from the approver's list
  version: integer("version").notNull().default(1),
  status: text("status").notNull().default("DRAFT"), // DRAFT | IN_REVIEW | APPROVED | RETIRED
  approvedBy: varchar("approved_by").references(() => careerMemberships.id),
  createdAt: createdAt(),
});

export const careerEvidence = pgTable("career_evidence", {
  id: id(),
  membershipId: varchar("membership_id").notNull().references(() => careerMemberships.id),
  competencyId: varchar("competency_id").notNull().references(() => careerCompetencies.id),
  assessmentId: varchar("assessment_id").references(() => careerAssessments.id),
  assessmentVersion: integer("assessment_version"),
  kind: text("kind").notNull(), // KNOWLEDGE | FIELD
  result: text("result").$type<CareerEvidenceResult>().notNull(),
  itemsIssued: integer("items_issued"),
  itemsCorrect: integer("items_correct"),
  contextTag: text("context_tag"),
  observedOn: text("observed_on").notNull(), // YYYY-MM-DD in the company's timezone
  jobRef: text("job_ref"), // job number only, never a homeowner's name or address
  note: text("note"),
  clientKey: text("client_key").notNull(), // makes a resend of the same saved form harmless
  secondLookRequestedAt: instant("second_look_requested_at"),
  voidedBy: varchar("voided_by").references(() => careerMemberships.id),
  voidedAt: instant("voided_at"),
  voidReason: text("void_reason"),
  createdAt: createdAt(),
}, (table) => ({
  clientKeyIdx: uniqueIndex("career_evidence_client_key_idx").on(table.clientKey),
  // One live field sign-off per person, skill, day and job. A manager who fills
  // the same sign-off in again as a new form cannot save it twice. Voided rows
  // are left out, so a mistake that was voided can be recorded again.
  fieldOnceIdx: uniqueIndex("career_evidence_field_once_idx")
    .on(table.membershipId, table.competencyId, table.observedOn, table.jobRef)
    .where(sql`${table.kind} = 'FIELD' AND ${table.voidedAt} IS NULL`),
  memberIdx: index("career_evidence_member_idx").on(table.membershipId, table.competencyId),
}));

export const careerSignoffs = pgTable("career_signoffs", {
  id: id(),
  evidenceId: varchar("evidence_id").notNull().references(() => careerEvidence.id),
  signerMembershipId: varchar("signer_membership_id").notNull().references(() => careerMemberships.id),
  decision: text("decision").$type<CareerSignoffDecision>().notNull(),
  signedAt: instant("signed_at").notNull().defaultNow(),
  createdAt: createdAt(),
}, (table) => ({
  evidenceIdx: uniqueIndex("career_signoffs_evidence_idx").on(table.evidenceId),
}));

export const careerSignoffAuthority = pgTable("career_signoff_authority", {
  id: id(),
  membershipId: varchar("membership_id").notNull().references(() => careerMemberships.id),
  certificationId: varchar("certification_id").notNull().references(() => careerCertifications.id),
  grantedBy: varchar("granted_by").references(() => careerMemberships.id),
  revokedAt: instant("revoked_at"),
  createdAt: createdAt(),
}, (table) => ({
  memberIdx: index("career_signoff_authority_member_idx").on(table.membershipId, table.certificationId),
}));

// Saved snapshot, rewritten after every evidence change. Screens and award
// decisions recompute from evidence and do not trust this table.
export const careerCompetencyProgress = pgTable("career_competency_progress", {
  id: id(),
  membershipId: varchar("membership_id").notNull().references(() => careerMemberships.id),
  competencyId: varchar("competency_id").notNull().references(() => careerCompetencies.id),
  knowledgeState: text("knowledge_state").notNull(), // NOT_NEEDED | NOT_STARTED | IN_PROGRESS | RECHECK_NEEDED | COMPLETE
  fieldState: text("field_state").notNull(), // NOT_NEEDED | NOT_STARTED | IN_PROGRESS | COMPLETE
  contextsSeen: json("contexts_seen").$type<string[]>().notNull(),
  distinctDays: integer("distinct_days").notNull().default(0),
  firstReadyAt: text("first_ready_at"), // YYYY-MM-DD the knowledge bar was first reached
  needsRefresher: boolean("needs_refresher").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => ({
  pairIdx: uniqueIndex("career_competency_progress_pair_idx").on(table.membershipId, table.competencyId),
}));

export const careerAwards = pgTable("career_awards", {
  id: id(),
  membershipId: varchar("membership_id").notNull().references(() => careerMemberships.id),
  certificationId: varchar("certification_id").notNull().references(() => careerCertifications.id),
  certificationVersion: integer("certification_version").notNull(),
  awardedBy: varchar("awarded_by").notNull().references(() => careerMemberships.id),
  awardedOn: text("awarded_on").notNull(), // YYYY-MM-DD
  expiresOn: text("expires_on"),
  status: text("status").notNull().default("ACTIVE"), // ACTIVE | EXPIRED | SUSPENDED | REVOKED
  statusReason: text("status_reason"),
  createdAt: createdAt(),
}, (table) => ({
  activeIdx: uniqueIndex("career_awards_active_idx")
    .on(table.membershipId, table.certificationId).where(sql`${table.status} = 'ACTIVE'`),
}));

// A pay step is a label, never an amount. There is deliberately no amount column.
export const careerPaySteps = pgTable("career_pay_steps", {
  id: id(),
  companyId: varchar("company_id").notNull().references(() => careerCompanies.id),
  roleId: varchar("role_id").references(() => careerRoles.id),
  label: text("label").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  externalRef: text("external_ref"),
  conditionsNote: text("conditions_note"),
  createdAt: createdAt(),
});

export const careerPayStepLinks = pgTable("career_pay_step_links", {
  id: id(),
  payStepId: varchar("pay_step_id").notNull().references(() => careerPaySteps.id),
  certificationId: varchar("certification_id").references(() => careerCertifications.id),
  levelId: varchar("level_id").references(() => careerLevels.id),
  createdAt: createdAt(),
});

export const careerAuditLog = pgTable("career_audit_log", {
  id: id(),
  companyId: varchar("company_id").notNull().references(() => careerCompanies.id),
  actorMembershipId: varchar("actor_membership_id").notNull().references(() => careerMemberships.id),
  action: text("action").notNull(), // SIGNOFF_RECORDED | EVIDENCE_VOIDED | CERTIFICATION_AWARDED | PAY_STEP_CREATED
  entityType: text("entity_type").notNull(),
  entityId: varchar("entity_id").notNull(),
  createdAt: createdAt(),
}, (table) => ({
  companyIdx: index("career_audit_log_company_idx").on(table.companyId, table.createdAt),
}));

export type CareerCompany = typeof careerCompanies.$inferSelect;
export type CareerMembership = typeof careerMemberships.$inferSelect;
export type CareerCertification = typeof careerCertifications.$inferSelect;
export type CareerCompetency = typeof careerCompetencies.$inferSelect;
export type CareerAssessment = typeof careerAssessments.$inferSelect;
export type CareerEvidence = typeof careerEvidence.$inferSelect;
export type CareerAward = typeof careerAwards.$inferSelect;
