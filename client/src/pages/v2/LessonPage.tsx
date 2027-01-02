import { useAuth } from "@/lib/useAuth";
import { isOlderKidGrade } from "@shared/grade";
/**
 * LessonPage (v2) — production wiring of the kid lesson.
 *
 * Lives at /v2/child/lesson/:lessonId (see App.tsx). Fetches the lesson_instance from
 * the existing API, runs the Goal, Show, Try, Check, Done flow, and wires the
 * intervention engine + completion endpoints.
 *
 * Answers are saved one at a time and the lesson is finished only after they are all
 * saved, because the server reads accuracy, mastery and treasures from them.
 */
import { useEffect, useRef, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { LessonPlayerCub, type ShowStep } from "@/components/v2/LessonPlayerCub";
import { LESSON_STEPS, type LessonStep } from "@/components/v2/primitives/ProgressChip";
import { AriIntervention, type InterventionActionTag } from "@/components/v2/primitives/AriIntervention";
import { AssessmentQuestion, type AssessmentQuestionData } from "@/components/v2/primitives/AssessmentQuestion";
import { HandsOnQuestion } from "@/components/v2/primitives/HandsOnQuestion";
import type { HandsOnActivity } from "@shared/handsOn";
import { AriCub } from "@/components/v2/primitives/AriCub";
import { Celebration } from "@/components/v2/primitives/Celebration";
import { KidButton } from "@/components/v2/primitives/KidButton";
import { TreasureReveal } from "@/components/v2/primitives/TreasureReveal";
import { SeaBackdrop } from "@/components/v2/World/Seascape";
import type { WorldData } from "@/components/v2/World/worldTypes";
import { skillPicture } from "@/components/v2/art/Pictures";
import { apiRequest } from "@/lib/queryClient";
import { nextCelebration, rememberHomecoming, type CelebrationKind } from "@/lib/playMemory";
import { useNarration } from "@/lib/useNarration";
import { useFaithVisibility } from "@/lib/faithVisibility";
import { filterFaithContent } from "@shared/faithFilter";
import {
  CELEBRATE_NEW_PLACE, CELEBRATE_RETRY, celebrateEffort, LESSON_LOAD_FAILED, SHOW_WHAT_YOU_KNOW, YOUR_TURN,
} from "@/lib/childCopy";
import { isTappable } from "@shared/answerMatch";
import { kidSkillName } from "@shared/kidSkillNames";
import { isPlaceSubject } from "@shared/places";
import type { NewTreasure } from "@shared/treasures";

interface InterventionResponse {
  action: InterventionActionTag;
  severity: "low" | "medium" | "high";
  reason: string;
}

interface LessonInstance {
  id: string;
  childId: string;
  olderKidVisual?: boolean;
  subject: string;
  title: string;
  goal?: string | null;
  objective: string;
  targetSkillName: string;
  teachPhase?: {
    conceptExplanation: string;
    workedExample?: { problem: string; answer: string; steps?: ShowStep[] };
  } | null;
  assessment?: {
    questions: AssessmentQuestionData[];
  } | null;
  faithAllowed?: boolean;
  faithIntegration?: {
    scripture?: string;
    tieIn?: string;
    optionalPrayer?: string;
  } | null;
  // Visible adapting: modality hints the player uses to turn on auto narration of
  // options (audio), picture-choice tiles (picture), and big tap targets (tap).
  adaptation?: {
    preferredModality: string | null;
    autoNarrate: boolean;
    autoReadOptions: boolean;
    presentation: "picture" | null;
    bigTargets: boolean;
  } | null;
  status: string;
}

// How long a right answer is enjoyed before the next question.
const ENJOY_MS = 1300;
const MAX_SAVE_WAIT_MS = 8000;

// What the child worked on, in words that finish "You worked hard on ...".
const WORKED_ON: Record<string, string> = {
  numbers: "counting", adding: "adding", shapes: "shapes", measure: "measuring", letters: "letters and sounds",
  rhyme: "rhyming", book: "reading", friends: "being kind", heart: "being kind", look: "exploring",
};

export default function LessonPage() {
  const [, params] = useRoute<{ lessonId: string }>("/v2/child/lesson/:lessonId");
  const lessonId = params?.lessonId ?? "";
  // A new lesson starts from a clean slate, even when one opens straight after another.
  return <Lesson key={lessonId} lessonId={lessonId} />;
}

function Lesson({ lessonId }: { lessonId: string }) {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { child, isImpersonating } = useAuth();
  const { speak, stop } = useNarration();

  // Pull queueId / queueItemId from the URL search params so we can mark the
  // daily-queue item COMPLETED when the lesson finishes.
  const [{ queueId, queueItemId }] = useState(() => {
    const search = new URLSearchParams(window.location.search);
    return { queueId: search.get("queueId") ?? "", queueItemId: search.get("queueItemId") ?? "" };
  });

  const [step, setStep] = useState<LessonStep>("goal");
  const [questionIndex, setQuestionIndex] = useState(0);
  // Tiles missed, per question and step, so going back to "show" does not reset them.
  const [missed, setMissed] = useState<Record<string, string[]>>({});
  const [help, setHelp] = useState<InterventionActionTag | null>(null);
  const [finish, setFinish] = useState<{ state: "saving" | "saved" | "failed"; treasures: NewTreasure[] }>({ state: "saving", treasures: [] });
  const [celebration, setCelebration] = useState<{ kind: CelebrationKind; line: string } | null>(null);
  const wrongStreak = useRef(0);
  const enjoyTimer = useRef<number>();
  // Where to come back to after Ari shows the example again.
  const resumeAt = useRef<{ step: LessonStep; questionIndex: number } | null>(null);
  // Saves run one after another through this chain.
  const saves = useRef<Promise<unknown>>(Promise.resolve());
  const characterHintShown = useRef(false);

  const { data: loadedLesson, error } = useQuery<LessonInstance>({
    queryKey: ["/api/adaptive/lessons", lessonId],
    enabled: !!lessonId,
    staleTime: 0,
  });
  const visibility = useFaithVisibility();
  const faithVisible = visibility.allowed && loadedLesson?.faithAllowed === true;
  const lesson = loadedLesson && !visibility.hidden
    ? loadedLesson
    : loadedLesson && !visibility.allowed
      ? filterFaithContent(loadedLesson, { hide: true })
      : loadedLesson;
  // Already loaded by the island. Only used for praise and for how big the reveal is.
  const world = lesson ? queryClient.getQueryData<WorldData>(["/api/world", lesson.childId]) : undefined;

  useEffect(() => () => window.clearTimeout(enjoyTimer.current), []);
  useEffect(() => {
    if (error) speak(LESSON_LOAD_FAILED);
  }, [error, speak]);

  const goHome = () => navigate("/v2/child/today");

  const stuckMutation = useMutation<InterventionResponse>({
    mutationFn: async () =>
      apiRequest("POST", "/api/intervention/manual", { lessonId, request: "stuck" }).then((r) => r.json()),
    onSuccess: (rec) => setHelp(rec.action),
    // Help must never be a dead tap: without the engine Ari still shows it again.
    onError: () => setHelp("model_with_ari"),
  });

  if (error) {
    return (
      <div className="kp-root fixed inset-0" data-testid="v2-lesson-load-error">
        <SeaBackdrop />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6">
          <AriCub mood="think" className="w-56 h-56" />
          <KidButton label="Back to the island" tone="go" size="huge" onClick={goHome}>
            <ArrowRight size={54} strokeWidth={3.2} aria-hidden />
          </KidButton>
        </div>
      </div>
    );
  }

  if (!lesson) {
    return (
      <div className="kp-root fixed inset-0" data-testid="v2-lesson-loading">
        <SeaBackdrop />
        <div className="absolute inset-0 flex items-center justify-center">
          <AriCub mood="wave" className="w-56 h-56" />
        </div>
      </div>
    );
  }

  const subject = isPlaceSubject(lesson.subject) ? lesson.subject : "READING";
  const picture = skillPicture(lesson.targetSkillName, lesson.subject);
  const questions = (lesson.assessment?.questions ?? []).filter(isTappable);
  const question = questions[questionIndex];
  const missKey = `${step}-${questionIndex}`;
  const missedHere = missed[missKey] ?? [];
  const example = lesson.teachPhase?.workedExample;

  const saveAttempt = (vars: { questionId: string; childAnswer: string; correctAnswer: string; isCorrect: boolean }) => {
    const send = () => apiRequest("POST", `/api/adaptive/lessons/${lessonId}/attempt`, vars);
    saves.current = saves.current
      .then(() => send().catch(send))
      .catch((err) => console.error("Failed to save an answer:", err));
  };

  const finishLesson = async () => {
    await saves.current;
    const send = () => apiRequest("POST", `/api/adaptive/lessons/${lessonId}/complete`, {}).then((r) => r.json());
    try {
      const done = (await send().catch(send)) as { treasures?: NewTreasure[] };
      const parentPreview = isImpersonating || (done as { parentPreview?: boolean }).parentPreview === true;
      if (!parentPreview) rememberHomecoming(lesson.subject);
      // Mark the daily-queue item COMPLETED so its sign leaves the island.
      if (!parentPreview && queueId && queueItemId) {
        await apiRequest("PATCH", `/api/daily-queue/${queueId}/items/${queueItemId}`, { status: "COMPLETED" }).catch(() => {});
      }
      void queryClient.invalidateQueries({ queryKey: ["/api/daily-queue"] });
      setFinish({ state: "saved", treasures: done.treasures ?? [] });
    } catch (err) {
      // The celebration still happens. The lesson stays open, so it can be finished later.
      console.error("Failed to finish the lesson:", err);
      setFinish({ state: "failed", treasures: [] });
    }
  };

  const celebrate = () => {
    window.clearTimeout(enjoyTimer.current);
    const kept = Object.values(missed).some((m) => m.length > 0);
    const place = world?.places.find((p) => p.subject === lesson.subject);
    const line = kept
      ? CELEBRATE_RETRY
      : place && !place.visited
        ? CELEBRATE_NEW_PLACE
        : celebrateEffort(WORKED_ON[picture] ?? "that");
    setCelebration({ kind: nextCelebration(), line });
    setStep("done");
    void finishLesson();
    // A very slow save must not hold the child here.
    window.setTimeout(() => setFinish((f) => (f.state === "saving" ? { ...f, state: "failed" } : f)), MAX_SAVE_WAIT_MS);
  };

  const goTo = (next: LessonStep) => {
    setQuestionIndex(0);
    if (next === "done" || ((next === "try" || next === "check") && questions.length === 0)) celebrate();
    else setStep(next);
  };

  const moveOn = () => {
    window.clearTimeout(enjoyTimer.current);
    enjoyTimer.current = window.setTimeout(() => {
      if (questionIndex < questions.length - 1) setQuestionIndex(questionIndex + 1);
      else goTo(step === "try" ? "check" : "done");
    }, ENJOY_MS);
  };

  const recommend = async () => {
    await saves.current; // The engine reads the answers just saved.
    try {
      const res = await fetch(`/api/intervention/recommend/${lessonId}`, { credentials: "include" });
      if (!res.ok) return;
      const rec = (await res.json()) as InterventionResponse;
      // Only surface non-trivial recommendations.
      if (rec.action !== "continue") setHelp(rec.action);
    } catch {
      // No recommendation. The hint and the glowing tile still help.
    }
  };

  const handleAnswer = (answer: string, isCorrect: boolean) => {
    saveAttempt({ questionId: question.questionId, childAnswer: answer, correctAnswer: String(question.correctAnswer), isCorrect });
    if (isCorrect) {
      wrongStreak.current = 0;
      moveOn();
      return;
    }
    setMissed((m) => ({ ...m, [missKey]: [...(m[missKey] ?? []), answer] }));
    wrongStreak.current += 1;
    // After two misses in a row, ask the intervention engine what would help.
    if (wrongStreak.current >= 2) void recommend();
  };

  const dismissHelp = () => {
    const action = help;
    setHelp(null);
    switch (action) {
      case "take_a_break":
        goHome();
        return;
      case "branch_to_prereq":
      case "swap_modality":
      case "model_with_ari":
      case "simplify":
        // Look at the example again, then carry on with the same question.
        if (step === "try" || step === "check") resumeAt.current = { step, questionIndex };
        setStep("show");
        return;
    }
  };

  const advance = () => {
    const back = resumeAt.current;
    if (step === "show" && back) {
      resumeAt.current = null;
      setStep(back.step);
      setQuestionIndex(back.questionIndex);
      return;
    }
    goTo(LESSON_STEPS[LESSON_STEPS.indexOf(step) + 1]);
  };

  const rest = () => {
    stop();
    // Rest always goes home, even when its save does not work.
    apiRequest("POST", "/api/intervention/manual", { lessonId, request: "break" }).catch(() => {});
    goHome();
  };

  return (
    <>
      <LessonPlayerCub
        subject={subject}
        title={kidSkillName(lesson.targetSkillName, lesson.subject, lesson.title)}
        picture={picture}
        olderKidVisual={lesson.olderKidVisual === true ? { skillName: lesson.targetSkillName || lesson.title } : undefined}
        goal={lesson.goal ?? lesson.objective}
        show={{
          intro: lesson.teachPhase?.conceptExplanation ?? "",
          problem: example?.problem || kidSkillName(lesson.targetSkillName, lesson.subject, lesson.title),
          steps: example?.steps ?? [],
          answer: example?.answer ?? "",
        }}
        currentStep={step}
        onStepTap={(s) => {
          window.clearTimeout(enjoyTimer.current);
          setStep(s);
          setQuestionIndex(0);
        }}
        faithLens={faithVisible ? {
          scripture: lesson.faithIntegration?.scripture ?? "",
          tieIn: lesson.faithIntegration?.tieIn ?? "",
          optionalPrayer: lesson.faithIntegration?.optionalPrayer,
        } : null}
        faithMode="subtle"
        onStuck={() => {
          if (!stuckMutation.isPending) stuckMutation.mutate();
        }}
        onBreak={rest}
        onAdvance={advance}
        showAdvance={step === "goal" || step === "show"}
        paused={help !== null}
      >
        {(step === "try" || step === "check") && question && question.activity && (
          <HandsOnQuestion
            key={missKey}
            question={{ questionId: question.questionId, prompt: question.prompt, hint: question.hint, activity: question.activity }}
            lead={questionIndex > 0 ? undefined : step === "try" ? YOUR_TURN : SHOW_WHAT_YOU_KNOW}
            onSubmit={handleAnswer}
            onTogether={() => {
              wrongStreak.current = 0;
              moveOn();
            }}
            missed={missedHere}
            paused={help !== null}
          />
        )}
        {(step === "try" || step === "check") && question && !question.activity && (
          <AssessmentQuestion
            key={missKey}
            question={question}
            lead={questionIndex > 0 ? undefined : step === "try" ? YOUR_TURN : SHOW_WHAT_YOU_KNOW}
            onSubmit={handleAnswer}
            onTogether={() => {
              wrongStreak.current = 0;
              moveOn();
            }}
            missed={missedHere}
            countFromStart={step === "try"}
            characterPreReader={lesson.subject === "CHARACTER" && !!child && (child.readingStage ?? "pre_reader") === "pre_reader" && !isOlderKidGrade(child.grade)}
            showCharacterHint={!characterHintShown.current}
            onCharacterHintShown={() => { characterHintShown.current = true; }}
            presentation={lesson.adaptation?.presentation ?? null}
            autoReadOptions={lesson.adaptation?.autoReadOptions ?? false}
            bigTargets={lesson.adaptation?.bigTargets ?? false}
            paused={help !== null}
          />
        )}
        {step === "done" && celebration && (
          <Celebration kind={celebration.kind} line={celebration.line} onDone={() => setCelebration(null)} />
        )}
        {step === "done" && !celebration &&
          (finish.treasures.length > 0 ? (
            <TreasureReveal
              treasures={finish.treasures}
              style={world?.play.effects.treasureReveal ?? "normal"}
              onDone={goHome}
            />
          ) : (
            <div className="flex flex-col items-center gap-8" data-testid="v2-lesson-done">
              <AriCub mood="hug" className="h-64 w-64 sm:h-80 sm:w-80" />
              <KidButton
                label="Back to the island"
                tone="go"
                size="huge"
                disabled={finish.state === "saving"}
                onClick={goHome}
                data-testid="v2-ready-advance-button"
              >
                <ArrowRight size={54} strokeWidth={3.2} aria-hidden />
              </KidButton>
            </div>
          ))}
      </LessonPlayerCub>
      {isImpersonating && step === "done" && !celebration && (
        <p className="sr-only" role="status" data-testid="parent-answer-notice">
          Parent preview. Your answers are not scored.
        </p>
      )}
      {help && <div className="kp-root"><AriIntervention action={help} onDismiss={dismissHelp} /></div>}
    </>
  );
}
