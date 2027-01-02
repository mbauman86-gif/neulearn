import { gradeForSkillPicking, startsAtOwnMiddleGrade } from "@shared/grade";
import { isFaithOnlySkill } from "@shared/middleSchoolCurriculum";
import { db } from "./db";
import { storage } from "./storage";
import { 
  skills, 
  skillEdges, 
  childSkillProgress, 
  curriculumStrands,
  milestones,
  childMilestoneProgress,
  yearEndGoals,
  childYearGoalProgress,
  learningSignals,
  childLearningProfile
} from "@shared/schema";
import { eq, and, inArray, sql, desc, asc } from "drizzle-orm";
import { normalizeContextTag, persistCorrection, skillLessons } from "./core/mastery/honest";

export interface SkillNode {
  id: string;
  name: string;
  subject: string;
  gradeLevel: string;
  strand: string;
  orderInStrand: number;
  prerequisites: string[]; // skill IDs that must be mastered first
  masteryLevel: string; // NOT_STARTED, DEVELOPING, PROFICIENT, FLUENT, TRANSFER
}

export interface NextSkillRecommendation {
  skill: SkillNode;
  reason: string;
  strandName: string;
  isReview: boolean;
  priority: number; // 1 = highest priority
}

export interface ProgressionContext {
  childId: string;
  grade: string;
  currentStrands: Array<{
    strandId: string;
    strandName: string;
    subject: string;
    progressPercent: number;
    currentSkillId?: string;
  }>;
  readySkills: SkillNode[];
  needsReviewSkills: SkillNode[];
  yearGoalProgress: Array<{
    goalTitle: string;
    subject: string;
    progressPercent: number;
    skillsRemaining: number;
  }>;
}

export class ProgressionEngine {
  
  async getSkillWithPrerequisites(skillId: string): Promise<SkillNode | null> {
    const skill = await db.query.skills.findFirst({
      where: eq(skills.id, skillId),
    });
    
    if (!skill) return null;
    
    const edges = await db.select({ prerequisiteId: skillEdges.prerequisiteSkillId })
      .from(skillEdges)
      .where(eq(skillEdges.dependentSkillId, skillId));
    
    return {
      id: skill.id,
      name: skill.name,
      subject: skill.subject,
      gradeLevel: skill.gradeLevel,
      strand: skill.strand,
      orderInStrand: skill.orderInStrand,
      prerequisites: edges.map(e => e.prerequisiteId),
      masteryLevel: "NOT_STARTED",
    };
  }
  
  async getSkillsForSubjectAndGrade(subject: string, grade: string): Promise<SkillNode[]> {
    const allSkills = await db.select().from(skills)
      .where(and(
        eq(skills.subject, subject),
        eq(skills.gradeLevel, grade)
      ))
      .orderBy(asc(skills.orderInStrand));
    
    const skillIds = allSkills.map(s => s.id);
    
    let edges: { prerequisiteId: string; dependentId: string }[] = [];
    if (skillIds.length > 0) {
      edges = await db.select({
        prerequisiteId: skillEdges.prerequisiteSkillId,
        dependentId: skillEdges.dependentSkillId,
      })
        .from(skillEdges)
        .where(inArray(skillEdges.dependentSkillId, skillIds));
    }
    
    const prereqMap = new Map<string, string[]>();
    for (const edge of edges) {
      const existing = prereqMap.get(edge.dependentId) || [];
      existing.push(edge.prerequisiteId);
      prereqMap.set(edge.dependentId, existing);
    }
    
    return allSkills.map(skill => ({
      id: skill.id,
      name: skill.name,
      subject: skill.subject,
      gradeLevel: skill.gradeLevel,
      strand: skill.strand,
      orderInStrand: skill.orderInStrand,
      prerequisites: prereqMap.get(skill.id) || [],
      masteryLevel: "NOT_STARTED",
    }));
  }
  
  /** Faith skills (grades 6 to 8) are hidden when the child's faith mode is VALUES_ONLY (NL-11). */
  async hidesFaith(childId: string): Promise<boolean> {
    const settings = await storage.getChildSettings(childId);
    return settings?.faithMode === "VALUES_ONLY";
  }

  async getChildMasteryLevels(childId: string): Promise<Map<string, string>> {
    const progress = await db.select().from(childSkillProgress)
      .where(eq(childSkillProgress.childId, childId));
    
    const masteryMap = new Map<string, string>();
    for (const p of progress) {
      masteryMap.set(p.skillId, p.masteryLevel);
    }
    return masteryMap;
  }
  
  isPrerequisiteMet(prereqSkillId: string, masteryLevels: Map<string, string>): boolean {
    const level = masteryLevels.get(prereqSkillId);
    // Prerequisite is met if skill is at PROFICIENT or higher (FLUENT, TRANSFER)
    return level === "PROFICIENT" || level === "FLUENT" || level === "TRANSFER";
  }
  
  areAllPrerequisitesMet(skill: SkillNode, masteryLevels: Map<string, string>): boolean {
    if (skill.prerequisites.length === 0) return true;
    return skill.prerequisites.every(prereq => this.isPrerequisiteMet(prereq, masteryLevels));
  }
  
  async getReadyToLearnSkills(
    childId: string, 
    subject: string, 
    grade: string
  ): Promise<SkillNode[]> {
    const subjectSkills = await this.getSkillsForSubjectAndGrade(subject, grade);
    const allSkills = (await this.hidesFaith(childId)) ? subjectSkills.filter((s) => !isFaithOnlySkill(s)) : subjectSkills;
    const masteryLevels = await this.getChildMasteryLevels(childId);
    
    const readySkills: SkillNode[] = [];
    
    for (const skill of allSkills) {
      skill.masteryLevel = masteryLevels.get(skill.id) || "NOT_STARTED";
      
      // Skip skills already at FLUENT or TRANSFER (fully mastered)
      if (skill.masteryLevel === "FLUENT" || skill.masteryLevel === "TRANSFER") continue;
      
      // Grades 6 to 8: own-grade skills are ready even if earlier prerequisites were never recorded.
      if (this.areAllPrerequisitesMet(skill, masteryLevels) || startsAtOwnMiddleGrade(grade, skill.gradeLevel)) {
        readySkills.push(skill);
      }
    }
    
    return readySkills.sort((a, b) => a.orderInStrand - b.orderInStrand);
  }
  
  async getNeedsReviewSkills(childId: string): Promise<SkillNode[]> {
    const progress = await db.select().from(childSkillProgress)
      .where(and(
        eq(childSkillProgress.childId, childId),
        eq(childSkillProgress.needsReinforcement, true)
      ));
    
    if (progress.length === 0) return [];
    
    const skillIds = progress.map(p => p.skillId);
    const skillRecords = await db.select().from(skills)
      .where(inArray(skills.id, skillIds));
    
    const masteryMap = new Map<string, string>();
    for (const p of progress) {
      masteryMap.set(p.skillId, p.masteryLevel);
    }
    
    const visibleRecords = (await this.hidesFaith(childId)) ? skillRecords.filter((s) => !isFaithOnlySkill(s)) : skillRecords;
    return visibleRecords.map(s => ({
      id: s.id,
      name: s.name,
      subject: s.subject,
      gradeLevel: s.gradeLevel,
      strand: s.strand,
      orderInStrand: s.orderInStrand,
      prerequisites: [],
      masteryLevel: masteryMap.get(s.id) || "DEVELOPING",
    }));
  }
  
  async getNextSkillRecommendations(
    childId: string,
    grade: string,
    subject?: string,
    limit: number = 5
  ): Promise<NextSkillRecommendation[]> {
    const recommendations: NextSkillRecommendation[] = [];
    
    const subjects = subject ? [subject] : ["MATH", "READING", "CHARACTER"];
    
    for (const subj of subjects) {
      const readySkills = await this.getReadyToLearnSkills(childId, subj, grade);
      
      const strands = await db.select().from(curriculumStrands)
        .where(and(
          eq(curriculumStrands.subject, subj),
          eq(curriculumStrands.grade, grade)
        ))
        .orderBy(asc(curriculumStrands.orderInSubject));
      
      const strandNames = new Map<string, string>();
      for (const strand of strands) {
        strandNames.set(strand.name.toLowerCase().replace(/\s+/g, '_'), strand.name);
      }
      
      for (const skill of readySkills.slice(0, 2)) {
        const strandName = strandNames.get(skill.strand) || skill.strand;
        
        let reason = "Next skill in sequence";
        let priority = 3;
        
        if (skill.masteryLevel === "NOT_STARTED") {
          reason = `New skill: ${skill.name}`;
          priority = 2;
        } else if (skill.masteryLevel === "DEVELOPING") {
          reason = `Continue building: ${skill.name}`;
          priority = 1;
        } else if (skill.masteryLevel === "PROFICIENT") {
          reason = `Almost fluent: ${skill.name}`;
          priority = 1;
        }
        
        recommendations.push({
          skill,
          reason,
          strandName,
          isReview: false,
          priority,
        });
      }
    }
    
    const needsReview = await this.getNeedsReviewSkills(childId);
    for (const skill of needsReview.slice(0, 2)) {
      recommendations.push({
        skill,
        reason: `Review needed: ${skill.name}`,
        strandName: skill.strand,
        isReview: true,
        priority: 0,
      });
    }
    
    return recommendations
      .sort((a, b) => a.priority - b.priority)
      .slice(0, limit);
  }
  
  async selectNextSkillForLesson(
    childId: string,
    grade: string,
    subject: string
  ): Promise<SkillNode | null> {
    const needsReview = await this.getNeedsReviewSkills(childId);
    const subjectReview = needsReview.filter(s => s.subject === subject);
    if (subjectReview.length > 0) {
      return subjectReview[0];
    }
    
    const readySkills = await this.getReadyToLearnSkills(childId, subject, grade);
    
    const inProgress = readySkills.filter(s => 
      s.masteryLevel === "DEVELOPING" || s.masteryLevel === "PROFICIENT"
    );
    if (inProgress.length > 0) {
      return inProgress[0];
    }
    
    const notStarted = readySkills.filter(s => s.masteryLevel === "NOT_STARTED");
    if (notStarted.length > 0) {
      return notStarted[0];
    }
    
    return null;
  }
  
  async getProgressionContext(childId: string, rawGrade: string): Promise<ProgressionContext> {
    // Read the grade loosely and clamp above 5 to 5, so "7", "Grade 7" or "3rd"
    // still find their goals and skills (Round 8, review 2 D).
    const grade = gradeForSkillPicking(rawGrade);
    const subjects = ["MATH", "READING", "CHARACTER"];
    const currentStrands: ProgressionContext["currentStrands"] = [];
    const allReadySkills: SkillNode[] = [];
    
    for (const subject of subjects) {
      const readySkills = await this.getReadyToLearnSkills(childId, subject, grade);
      allReadySkills.push(...readySkills);
      
      if (readySkills.length > 0) {
        const currentSkill = readySkills.find(s => 
          s.masteryLevel === "DEVELOPING" || s.masteryLevel === "PROFICIENT"
        ) || readySkills[0];
        
        // Count only the skills included in this subject's and grade's denominator.
        const hideFaith = subject === "CHARACTER" && await this.hidesFaith(childId);
        const subjectSkills = (await db.select().from(skills).where(and(
          eq(skills.subject, subject),
          eq(skills.gradeLevel, grade)
        ))).filter((s) => !(hideFaith && isFaithOnlySkill(s)));
        const visibleIds = new Set(subjectSkills.map((s) => s.id));
        const progress = await db.select().from(childSkillProgress)
          .where(eq(childSkillProgress.childId, childId));
        const total = subjectSkills.length;
        const mastered = new Set(progress
          .filter((p) => visibleIds.has(p.skillId) && (p.masteryLevel === "FLUENT" || p.masteryLevel === "TRANSFER"))
          .map((p) => p.skillId)).size;

        currentStrands.push({
          strandId: currentSkill.strand,
          strandName: currentSkill.strand,
          subject,
          progressPercent: total > 0 ? Math.round((mastered / total) * 100) : 0,
          currentSkillId: currentSkill.id,
        });
      }
    }
    
    const needsReviewSkills = await this.getNeedsReviewSkills(childId);
    
    const goals = await db.select().from(yearEndGoals)
      .where(eq(yearEndGoals.grade, grade));

    // Values Only children never see faith-only skills. Drop them from each goal's
    // denominator so the percent stays honest, and skip any goal that is left with no
    // visible required skills (a faith-only goal must not be revealed to them).
    const hideFaithGoals = await this.hidesFaith(childId);
    const goalSkillRows = hideFaithGoals
      ? await db.select().from(skills)
      : [];
    const faithSkillIds = new Set(goalSkillRows.filter((s) => isFaithOnlySkill(s)).map((s) => s.id));

    const yearGoalProgress: ProgressionContext["yearGoalProgress"] = [];
    for (const goal of goals) {
      const originalRequired = goal.requiredSkillIds || [];
      const requiredSkillIds = hideFaithGoals
        ? originalRequired.filter((id) => !faithSkillIds.has(id))
        : originalRequired;
      // A goal whose required skills were all faith-only is a faith goal for this child; hide it.
      if (hideFaithGoals && originalRequired.length > 0 && requiredSkillIds.length === 0) {
        continue;
      }
      const masteredSkills = await db.select({ count: sql<number>`count(*)` })
        .from(childSkillProgress)
        .where(and(
          eq(childSkillProgress.childId, childId),
          // The mastery engine never assigns "MASTERED"; FLUENT and TRANSFER are its mastered levels.
          sql`${childSkillProgress.masteryLevel} IN ('FLUENT', 'TRANSFER')`,
          inArray(childSkillProgress.skillId, requiredSkillIds.length > 0 ? requiredSkillIds : ["__none__"])
        ));
      
      const mastered = Number(masteredSkills[0]?.count || 0);
      const total = requiredSkillIds.length;
      
      yearGoalProgress.push({
        goalTitle: goal.title,
        subject: goal.subject,
        progressPercent: total > 0 ? Math.round((mastered / total) * 100) : 0,
        skillsRemaining: total - mastered,
      });
    }
    
    return {
      childId,
      grade,
      currentStrands,
      readySkills: allReadySkills,
      needsReviewSkills,
      yearGoalProgress,
    };
  }
  
  async recordLearningSignal(
    childId: string,
    signalType: string,
    data: {
      lessonInstanceId?: string;
      skillId?: string;
      questionId?: string;
      attemptNumber?: number;
      isCorrect?: boolean;
      timeSpentSeconds?: number;
      hintLevel?: number;
      voiceConfidenceScore?: number;
      activityId?: string;
      wasSkipped?: boolean;
      expressedFrustration?: boolean;
      expressedConfidence?: boolean;
      [key: string]: unknown;
    },
    // ARCHITECTURE.md §3: one feed, three channels. Optional so pre-Slice-1 callers
    // (still passing no channel) keep writing the same rows they always have —
    // channel stays null on those until the backfill migration runs.
    channel?: "mastery" | "disposition" | "fluency",
  ): Promise<void> {
    await db.insert(learningSignals).values({
      childId,
      lessonInstanceId: data.lessonInstanceId,
      skillId: data.skillId,
      signalType,
      channel: channel ?? null,
      data: {
        // Spread first so channel-specific payloads (fluency's mode/speed/misTapCount,
        // disposition's subject/timeOfDay/etc — see learningSignalSchema in shared/schema.ts)
        // survive; the named fields below are the mastery-channel shape and win on conflict.
        ...data,
        questionId: data.questionId,
        attemptNumber: data.attemptNumber,
        isCorrect: data.isCorrect,
        timeSpentSeconds: data.timeSpentSeconds,
        hintLevel: data.hintLevel,
        voiceConfidenceScore: data.voiceConfidenceScore,
        activityId: data.activityId,
        wasSkipped: data.wasSkipped,
        expressedFrustration: data.expressedFrustration,
        expressedConfidence: data.expressedConfidence,
      },
    });
  }
  
  /**
   * Update a child's mastery for one skill based on a single attempt's outcome.
   *
   * Mastery-real transition rules (replaces shallow 75%/3-attempts pattern, 2026-05-04):
   *
   *   DEVELOPING  → ≥1 attempt
   *   PROFICIENT  → ≥80% rate AND ≥5 attempts AND ≥3 distinct contexts AND ≥2 distinct days
   *   FLUENT      → ≥90% rate AND ≥7 attempts AND ≥4 distinct contexts AND ≥4 distinct days
   *                 AND already PROFICIENT for ≥3 days (retention check)
   *   TRANSFER    → ≥95% rate AND ≥10 attempts AND ≥5 distinct contexts AND ≥7 distinct days
   *                 AND already FLUENT for ≥7 days (long retention)
   *
   * `contextTag` should be a stable identifier of the problem framing — typically the
   * lesson template id. If the same tag is seen repeatedly, it does NOT count as a new
   * context. Without varied contexts a kid can't earn promotion past DEVELOPING — this is
   * the entire point of the rewrite.
   *
   * Demotion: if a child gets multiple wrong in a row after promotion, we mark
   * needsReinforcement and let the next session's queue handle re-teaching, but we don't
   * silently drop their state — visible struggle is what triggers the intervention engine.
   */
  async updateChildMastery(
    childId: string,
    skillId: string,
    outcome: {
      isCorrect: boolean;
      confidence?: number;
      hintsUsed?: number;
      voiceScore?: number;
      contextTag?: string;
    }
  ): Promise<void> {
    // Correct rows written before retries stopped counting and before lesson labels were
    // normalized, so new evidence builds on honest counts.
    await persistCorrection(childId, skillId);
    const existing = await db.select().from(childSkillProgress)
      .where(and(
        eq(childSkillProgress.childId, childId),
        eq(childSkillProgress.skillId, skillId)
      ))
      .limit(1);

    const current = existing[0];
    const nowDate = new Date();
    const today = nowDate.toISOString().split('T')[0];

    const previousMastery = current?.masteryLevel || "NOT_STARTED";
    let evidenceCount = (current?.evidenceCount || 0) + 1;
    let successCount = current?.successCount || 0;
    let attemptCount = (current?.attemptCount || 0) + 1;
    if (outcome.isCorrect) successCount++;
    const successRate = attemptCount > 0 ? successCount / attemptCount : 0;

    // Track varied contexts. A new context (lesson template id, mode, etc.) bumps the variety
    // counter only the first time it's seen for this child+skill pair.
    const skillLessonData = outcome.contextTag ? await skillLessons(childId, skillId) : null;
    const contextTag = outcome.contextTag ? normalizeContextTag(outcome.contextTag, skillLessonData?.lessons ?? []) : undefined;
    const previousTags: string[] = ((current?.contextTagsSeen as string[] | null) ?? [])
      .map((t) => normalizeContextTag(t, skillLessonData?.lessons ?? []));
    const tagsSet = new Set(previousTags);
    if (contextTag && !tagsSet.has(contextTag)) {
      tagsSet.add(contextTag);
    }
    const contextVarietyCount = tagsSet.size;
    const contextTagsSeen = Array.from(tagsSet);

    // Track distinct calendar days. Increment when today is a different day than the last
    // recorded practice date. This prevents a kid from cramming all evidence into one session.
    const isNewDay = current?.lastPracticeDate !== today;
    const practiceDaysCount = (current?.practiceDaysCount ?? 0) + (isNewDay ? 1 : 0);

    // Retention windows for promotion gates.
    const daysSinceProficient = current?.firstProficientAt
      ? Math.floor((nowDate.getTime() - new Date(current.firstProficientAt).getTime()) / 86400000)
      : 0;
    const daysSinceFluent = current?.firstFluentAt
      ? Math.floor((nowDate.getTime() - new Date(current.firstFluentAt).getTime()) / 86400000)
      : 0;

    // Compute the new mastery level. We never auto-demote — we surface struggle via
    // needsReinforcement and let the engine route remedial content.
    let newMasteryLevel = previousMastery === "NOT_STARTED" ? "DEVELOPING" : previousMastery;

    const proficientGate =
      successRate >= 0.8 && attemptCount >= 5 && contextVarietyCount >= 3 && practiceDaysCount >= 2;
    const fluentGate =
      successRate >= 0.9 &&
      attemptCount >= 7 &&
      contextVarietyCount >= 4 &&
      practiceDaysCount >= 4 &&
      daysSinceProficient >= 3;
    const transferGate =
      successRate >= 0.95 &&
      attemptCount >= 10 &&
      contextVarietyCount >= 5 &&
      practiceDaysCount >= 7 &&
      daysSinceFluent >= 7;

    if (transferGate && previousMastery === "FLUENT") {
      newMasteryLevel = "TRANSFER";
    } else if (fluentGate && (previousMastery === "PROFICIENT" || previousMastery === "FLUENT")) {
      newMasteryLevel = "FLUENT";
    } else if (proficientGate && (previousMastery === "DEVELOPING" || previousMastery === "PROFICIENT")) {
      newMasteryLevel = "PROFICIENT";
    }

    const needsReinforcement =
      !outcome.isCorrect ||
      (outcome.hintsUsed !== undefined && outcome.hintsUsed >= 2) ||
      (outcome.voiceScore !== undefined && outcome.voiceScore < 60);

    // Stamp first-promotion timestamps the moment we cross each gate, so future calls can
    // run the retention checks against them. Don't overwrite once set.
    const firstProficientAt =
      current?.firstProficientAt ??
      (newMasteryLevel === "PROFICIENT" || newMasteryLevel === "FLUENT" || newMasteryLevel === "TRANSFER"
        ? nowDate
        : null);
    const firstFluentAt =
      current?.firstFluentAt ??
      (newMasteryLevel === "FLUENT" || newMasteryLevel === "TRANSFER" ? nowDate : null);

    if (current) {
      await db.update(childSkillProgress)
        .set({
          masteryLevel: newMasteryLevel,
          evidenceCount,
          successCount,
          attemptCount,
          lastPracticeDate: today,
          lastPracticeTimestamp: nowDate,
          lastScore: outcome.isCorrect ? 100 : undefined,
          needsReinforcement: needsReinforcement ? true : false,
          contextVarietyCount,
          contextTagsSeen,
          practiceDaysCount,
          firstProficientAt,
          firstFluentAt,
          updatedAt: nowDate,
        })
        .where(eq(childSkillProgress.id, current.id));
    } else {
      await db.insert(childSkillProgress).values({
        childId,
        skillId,
        masteryLevel: newMasteryLevel,
        evidenceCount,
        successCount,
        attemptCount,
        lastPracticeDate: today,
        lastPracticeTimestamp: nowDate,
        lastScore: outcome.isCorrect ? 100 : undefined,
        needsReinforcement: needsReinforcement ? true : false,
        contextVarietyCount,
        contextTagsSeen,
        practiceDaysCount: 1,
        firstProficientAt,
        firstFluentAt,
      });
    }
  }
  
  async getLearningProfileForAI(childId: string): Promise<{
    strengths: string[];
    struggles: string[];
    preferredModes: string[];
    averageSessionMinutes: number;
    hintUsagePattern: string;
    voiceConfidenceAverage: number;
    recentSuccessRate: number;
  }> {
    const profile = await db.select().from(childLearningProfile)
      .where(eq(childLearningProfile.childId, childId))
      .limit(1);
    
    const recentSignals = await db.select().from(learningSignals)
      .where(eq(learningSignals.childId, childId))
      .orderBy(desc(learningSignals.createdAt))
      .limit(50);
    
    const strengths: string[] = [];
    const struggles: string[] = [];
    let totalVoiceScore = 0;
    let voiceCount = 0;
    let correctCount = 0;
    let attemptCount = 0;
    
    for (const signal of recentSignals) {
      const data = signal.data as any;
      if (data.voiceConfidenceScore) {
        totalVoiceScore += data.voiceConfidenceScore;
        voiceCount++;
      }
      if (data.isCorrect !== undefined) {
        attemptCount++;
        if (data.isCorrect) correctCount++;
      }
    }
    
    const lp = profile[0];
    const subjectStrengths = lp?.subjectStrengths || {};
    
    for (const [subject, stats] of Object.entries(subjectStrengths)) {
      const s = stats as { averageScore: number; struggleRate: number };
      if (s.averageScore >= 80) {
        strengths.push(subject);
      }
      if (s.struggleRate >= 40) {
        struggles.push(subject);
      }
    }
    
    let hintPattern = "moderate";
    if (lp?.hintUsageRate !== undefined && lp?.hintUsageRate !== null) {
      if (lp.hintUsageRate < 20) hintPattern = "independent";
      else if (lp.hintUsageRate > 50) hintPattern = "needs_support";
    }
    
    return {
      strengths,
      struggles,
      preferredModes: (lp?.preferredInteractionTypes as string[]) || [],
      averageSessionMinutes: lp?.averageSessionMinutes || 10,
      hintUsagePattern: hintPattern,
      voiceConfidenceAverage: voiceCount > 0 ? Math.round(totalVoiceScore / voiceCount) : 75,
      recentSuccessRate: attemptCount > 0 ? Math.round((correctCount / attemptCount) * 100) : 70,
    };
  }
}

export const progressionEngine = new ProgressionEngine();
