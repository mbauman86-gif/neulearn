/**
 * LessonPlayerCubDemo — preview route for the kid lesson, at `/v2/preview/lesson-cub`.
 *
 * Mock data, no sign in, nothing saved. Good for looking at tiles, counting and the
 * retry flow on any device.
 */
import { useState } from "react";
import { LessonPlayerCub } from "@/components/v2/LessonPlayerCub";
import { LESSON_STEPS, type LessonStep } from "@/components/v2/primitives/ProgressChip";
import { AssessmentQuestion, type AssessmentQuestionData } from "@/components/v2/primitives/AssessmentQuestion";
import { Celebration } from "@/components/v2/primitives/Celebration";

const QUESTIONS: Record<"try" | "check", AssessmentQuestionData> = {
  try: {
    questionId: "demo-1", prompt: "What is 2 + 1?", type: "choice", options: ["3", "7", "9"], correctAnswer: "3",
    hint: "Hold up 2 fingers, then 1 more, and count them all.", countables: { object: "apple", groups: [2, 1] },
  },
  check: {
    questionId: "demo-2", prompt: "Which word rhymes with 'cat'?", type: "choice", options: ["hat", "dog", "sun"], correctAnswer: "hat",
    hint: "Cat and hat both end with the same sound.",
  },
};

export default function LessonPlayerCubDemo() {
  const [step, setStep] = useState<LessonStep>("goal");
  const [missed, setMissed] = useState<string[]>([]);
  const next = () => {
    setMissed([]);
    setStep(LESSON_STEPS[Math.min(LESSON_STEPS.indexOf(step) + 1, LESSON_STEPS.length - 1)]);
  };
  const nextSoon = () => window.setTimeout(next, 1300);

  return (
    <LessonPlayerCub
      subject={step === "check" ? "READING" : "MATH"}
      title="Add little numbers"
      picture="adding"
      goal="Today you will learn to add small numbers."
      show={{
        intro: "",
        problem: "Let's solve 2 + 1 together!",
        steps: [
          { instruction: "First, hold up 2 fingers on one hand", visual: "2" },
          { instruction: "Now hold up 1 finger on your other hand", visual: "1" },
          { instruction: "Count all your fingers together: 1, 2, 3!", visual: "3" },
        ],
        answer: "So 2 + 1 = 3! Great job!",
      }}
      currentStep={step}
      onStepTap={setStep}
      faithLens={{ scripture: "Train up a child in the way he should go.", tieIn: "Each small step is a kind of training." }}
      faithMode="subtle"
      onStuck={() => setStep("show")}
      onBreak={() => setStep("goal")}
      onAdvance={next}
      showAdvance={step === "goal" || step === "show"}
    >
      {(step === "try" || step === "check") && (
        <AssessmentQuestion
          key={step}
          question={QUESTIONS[step]}
          onSubmit={(answer, right) => (right ? nextSoon() : setMissed((m) => [...m, answer]))}
          onTogether={nextSoon}
          missed={missed}
          countFromStart={step === "try"}
        />
      )}
      {step === "done" && <Celebration kind="petals" line="You did it! You worked hard on adding." onDone={() => setStep("goal")} />}
    </LessonPlayerCub>
  );
}
