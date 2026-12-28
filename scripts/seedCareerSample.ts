/**
 * Seeds SAMPLE data for the career ladder. Run with:
 *   npx tsx scripts/seedCareerSample.ts
 *
 * Everything here is made up. It is not a Smoke Alert standard, and the people
 * are not real. Safe to run twice: if the sample company exists, it stops.
 *
 * Password for all three sample logins: CAREER_SAMPLE_PASSWORD, or
 * "sample-only-password" on a development machine. In production the variable
 * is required, so a published default can never open a hosted instance.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { db, pool } from "../server/db";
import { users } from "../shared/schema";
import {
  careerAssessments,
  careerCertifications,
  careerCompanies,
  careerCompetencies,
  careerLevelAssignments,
  careerLevelCertifications,
  careerLevels,
  careerMemberships,
  careerRoles,
  careerSignoffAuthority,
  type CareerAccessRole,
  type CareerCheckQuestion,
} from "../shared/careerSchema";
import { localDate } from "../server/modules/career/rules";

export const SAMPLE_COMPANY = "Sample Fire Safety Co (sample data)";
export const SAMPLE_CERTIFICATION = "Inspection basics (sample, not a Smoke Alert standard)";
export const SAMPLE_LOGINS = {
  employee: "tech@example.test",
  manager: "manager@example.test",
  owner: "owner@example.test",
};
const DEV_PASSWORD = "sample-only-password";

const SITUATIONS = ["Single family home (sample)", "Small office (sample)", "Apartment unit (sample)"];

// [prompt, right answer, wrong answer, wrong answer]
type SampleItem = [string, string, string, string];

const COMPETENCIES: Array<{ name: string; standard: string; checklist: string[]; items: SampleItem[] }> = [
  {
    name: "Prepare for the visit (sample)",
    standard: "Sample standard: read the work order, bring what it calls for, and confirm the job before starting.",
    checklist: ["Read the work order (sample)", "Confirmed the job number (sample)", "Had the listed items ready (sample)"],
    items: [
      ["What do you read before you leave for the job?", "The work order", "Yesterday's work order", "Nothing"],
      ["What do you confirm when you arrive?", "The job number", "The weather", "The radio station"],
      ["An item on the list is missing. What do you do first?", "Tell the office", "Say nothing", "Start and hope"],
      ["Who can change what the job covers?", "The office", "A neighbor", "Anyone on site"],
      ["When do you check your list?", "Before starting", "Only if asked", "The next day"],
    ],
  },
  {
    name: "Complete the walkthrough (sample)",
    standard: "Sample standard: follow the approved checklist in order and write down what you see as you go.",
    checklist: ["Followed the checklist in order (sample)", "Wrote notes during the visit (sample)", "Left no step blank (sample)"],
    items: [
      ["What order do you work in?", "The checklist order", "Any order", "Shortest first"],
      ["When do you write notes?", "As you go", "At the end of the week", "Never"],
      ["You could not complete a step. What do you write?", "That it was not completed, and why", "That it was completed", "Nothing"],
      ["You are unsure about a step. What do you do?", "Stop and ask", "Guess", "Skip it quietly"],
      ["What does a blank step mean to the next reader?", "They cannot tell if it was done", "It was done", "It does not matter"],
    ],
  },
  {
    name: "Explain the results (sample)",
    standard: "Sample standard: explain what you found in plain words, answer honestly, and say what happens next.",
    checklist: ["Used plain words (sample)", "Answered questions honestly (sample)", "Said what happens next (sample)"],
    items: [
      ["How do you explain what you found?", "In plain words", "In code numbers only", "You do not"],
      ["You do not know an answer. What do you say?", "That you will find out", "A guess", "That it is not important"],
      ["What do you cover last?", "What happens next", "Your lunch plans", "Nothing"],
      ["Someone disagrees with a result. What do you do?", "Show them your notes", "Argue", "Change the result"],
      ["Where do the results come from?", "What you saw and wrote down", "What they hoped for", "The last visit"],
    ],
  },
];

function buildQuestions(items: SampleItem[], situation: string, offset: number): CareerCheckQuestion[] {
  return items.map(([prompt, right, wrongA, wrongB], i) => {
    // Move the right answer around so its position gives nothing away.
    const options = [right, wrongA, wrongB].map((text, n) => ({ id: `o${n + 1}`, text }));
    const turn = (i + offset) % options.length;
    return {
      id: `q${i + 1}`,
      prompt: `${situation}: ${prompt}`,
      options: [...options.slice(turn), ...options.slice(0, turn)].map((o, n) => ({ id: "abc"[n], text: o.text })),
      correctOptionId: "abc"[(options.length - turn) % options.length],
    };
  });
}

export async function seedCareerSample(password: string): Promise<{ created: boolean }> {
  const passwordHash = await bcrypt.hash(password, 10);

  return (db as any).transaction(async (tx: any) => {
    const [existing] = await tx.select().from(careerCompanies).where(eq(careerCompanies.name, SAMPLE_COMPANY));
    if (existing) return { created: false };

    const [company] = await tx.insert(careerCompanies).values({ name: SAMPLE_COMPANY }).returning();

    const addMember = async (
      email: string, displayName: string, accessRoles: CareerAccessRole[], managerMembershipId?: string,
    ) => {
      // Not role PARENT: these logins belong to the career ladder, not a family.
      const [user] = await tx.insert(users).values({ email, passwordHash, role: "CAREER" }).returning();
      const [member] = await tx.insert(careerMemberships).values({
        companyId: company.id, userId: user.id, displayName, accessRoles, managerMembershipId,
        locationLabel: "Sample branch",
      }).returning();
      return member;
    };
    const owner = await addMember(SAMPLE_LOGINS.owner, "Sample Owner", ["OWNER"]);
    const manager = await addMember(SAMPLE_LOGINS.manager, "Sample Manager", ["MANAGER"], owner.id);
    const employee = await addMember(SAMPLE_LOGINS.employee, "Sample Tech", ["EMPLOYEE"], manager.id);

    const [role] = await tx.insert(careerRoles).values({
      companyId: company.id, name: "Technician (sample)", description: "Placeholder role", status: "APPROVED",
    }).returning();
    const levels = await tx.insert(careerLevels).values(
      [1, 2, 3, 4, 5].map((n) => ({
        roleId: role.id, name: `Level ${n} (placeholder)`, rankOrder: n, summary: "Placeholder. The real levels are not set yet.",
      })),
    ).returning();
    await tx.insert(careerLevelAssignments).values({
      membershipId: employee.id, levelId: levels[0].id, assignedBy: owner.id,
      startedOn: localDate(new Date(), company.timezone),
    });

    const [certification] = await tx.insert(careerCertifications).values({
      companyId: company.id, name: SAMPLE_CERTIFICATION, status: "APPROVED",
      approvedBy: owner.id, approvedAt: new Date(),
    }).returning();
    await tx.insert(careerLevelCertifications).values({ levelId: levels[1].id, certificationId: certification.id });
    await tx.insert(careerSignoffAuthority).values({
      membershipId: manager.id, certificationId: certification.id, grantedBy: owner.id,
    });

    for (const [index, sample] of Array.from(COMPETENCIES.entries())) {
      const [competency] = await tx.insert(careerCompetencies).values({
        certificationId: certification.id, name: sample.name, standardText: sample.standard, sortOrder: index,
      }).returning();
      await tx.insert(careerAssessments).values([
        ...SITUATIONS.map((situation, n) => ({
          competencyId: competency.id,
          kind: "CHECK",
          contextTag: situation,
          content: { title: `Sample check: ${situation}`, questions: buildQuestions(sample.items, situation, n) },
          status: "APPROVED",
          approvedBy: owner.id,
        })),
        {
          competencyId: competency.id,
          kind: "FIELD_CHECKLIST",
          content: { title: "Sample field checklist", checklist: sample.checklist },
          status: "APPROVED",
          approvedBy: owner.id,
        },
      ]);
    }
    return { created: true };
  });
}

async function main() {
  const password = process.env.CAREER_SAMPLE_PASSWORD;
  if (!password && process.env.NODE_ENV === "production") {
    throw new Error("Set CAREER_SAMPLE_PASSWORD before seeding sample logins in production");
  }
  const { created } = await seedCareerSample(password || DEV_PASSWORD);
  console.log(created ? "Sample career data added." : "Sample career data is already there. Nothing changed.");
  console.log(`Logins: ${Object.values(SAMPLE_LOGINS).join(", ")}`);
  console.log(`Password: ${password ? "the value of CAREER_SAMPLE_PASSWORD at first seed" : DEV_PASSWORD}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
