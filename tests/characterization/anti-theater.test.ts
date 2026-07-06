import { describe, it, expect, beforeAll } from "vitest";
import { db } from "../../server/db";
import { users, children, skills, childSkillProgress } from "../../shared/schema";
import { eq, and } from "drizzle-orm";
import { progressionEngine } from "../../server/progressionEngine";

// ARCHITECTURE.md §6 / BUILD-PLAN.md Slice 0: the May-2026 "mastery theater"
// finding was PROFICIENT triggered at 75% success across 3 attempts, no
// spacing or varied-context tracking. progressionEngine.updateChildMastery
// was rewritten to require distinct contexts AND distinct days, not just a
// success rate — this test is the guard rail that keeps it that way. If
// someone "simplifies" the gates under deadline pressure, this goes red.
describe("anti-theater guard (Wall D)", () => {
  let childId: string;
  let skillId: string;

  beforeAll(async () => {
    const [user] = await db.insert(users).values({
      email: `anti-theater-${Math.random().toString(36).slice(2)}@example.com`,
      passwordHash: "not-a-real-hash",
    }).returning();

    const [child] = await db.insert(children).values({
      parentId: user.id,
      name: "Anti Theater Kid",
      grade: "1",
      username: `at-kid-${Math.random().toString(36).slice(2)}`,
      pinHash: "not-a-real-hash",
    }).returning();

    const [skill] = await db.insert(skills).values({
      subject: "MATH",
      strand: "number_sense",
      gradeLevel: "1",
      name: "Anti-Theater Test Skill",
      description: "fixture skill for the anti-theater guard test",
    }).returning();

    childId = child.id;
    skillId = skill.id;
  });

  async function getProgress() {
    const rows = await db.select().from(childSkillProgress).where(
      and(eq(childSkillProgress.childId, childId), eq(childSkillProgress.skillId, skillId)),
    ).limit(1);
    return rows[0];
  }

  it("never promotes past DEVELOPING on same-day, same-context evidence, no matter how many attempts", async () => {
    // 20 perfect attempts, same day, same context tag — a "theater" engine
    // (75%-across-3-attempts style) would promote this to PROFICIENT or
    // higher almost immediately. The real engine must not.
    for (let i = 0; i < 20; i++) {
      await progressionEngine.updateChildMastery(childId, skillId, {
        isCorrect: true,
        contextTag: "same-worksheet",
      });
    }

    const progress = await getProgress();
    expect(progress).toBeDefined();
    expect(progress!.attemptCount).toBe(20);
    expect(progress!.successCount).toBe(20);
    expect(progress!.contextVarietyCount).toBe(1);
    expect(progress!.practiceDaysCount).toBe(1);
    // The actual invariant: same-day/same-context evidence is capped at DEVELOPING.
    expect(progress!.masteryLevel).toBe("DEVELOPING");
    expect(["PROFICIENT", "FLUENT", "TRANSFER"]).not.toContain(progress!.masteryLevel);
  });

  it("does not promote on varied context alone without distinct practice days", async () => {
    // Same day, but 5 different context tags and a high success rate — still
    // missing the "≥2 distinct days" leg of the PROFICIENT gate.
    const contexts = ["ctx-a", "ctx-b", "ctx-c", "ctx-d", "ctx-e"];
    for (const ctx of contexts) {
      await progressionEngine.updateChildMastery(childId, skillId, {
        isCorrect: true,
        contextTag: ctx,
      });
    }

    const progress = await getProgress();
    expect(progress!.contextVarietyCount).toBeGreaterThanOrEqual(5);
    expect(progress!.practiceDaysCount).toBe(1);
    expect(progress!.masteryLevel).toBe("DEVELOPING");
  });
});
