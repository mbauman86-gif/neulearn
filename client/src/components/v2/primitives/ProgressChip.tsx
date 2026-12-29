/**
 * ProgressChip — five stepping stones at the top of every lesson: Goal, Show, Try, Check,
 * Done. Ari hops along them. Stones already behind him are tappable to look again.
 */
import { AriCub } from "./AriCub";

export type LessonStep = "goal" | "show" | "try" | "check" | "done";

export const LESSON_STEPS: ReadonlyArray<LessonStep> = ["goal", "show", "try", "check", "done"];

const STEP_LABELS: Readonly<Record<LessonStep, string>> = {
  goal: "Goal",
  show: "Show",
  try: "Try",
  check: "Check",
  done: "Done",
};

export interface ProgressChipProps {
  readonly currentStep: LessonStep;
  /** Called for a stone before the current one. */
  readonly onStepTap?: (step: LessonStep) => void;
}

export function ProgressChip({ currentStep, onStepTap }: ProgressChipProps) {
  const current = LESSON_STEPS.indexOf(currentStep);
  return (
    <div className="relative flex items-end pt-7" data-testid="v2-progress-chip">
      {LESSON_STEPS.map((step, i) => {
        const tappable = i < current && !!onStepTap;
        return (
          <button
            key={step}
            type="button"
            disabled={!tappable}
            onClick={tappable ? () => onStepTap(step) : undefined}
            // The stone is small; the area to tap is a full 64px.
            className="flex h-16 w-14 sm:w-[72px] items-end justify-center pb-1"
            aria-label={`${STEP_LABELS[step]}${i === current ? ", you are here" : i < current ? ", look again" : ""}`}
            aria-current={i === current ? "step" : undefined}
            data-testid={`v2-progress-segment-${step}`}
          >
            <span
              className={`h-6 w-11 sm:h-7 sm:w-14 rounded-[50%] border-b-[6px] transition-colors ${
                i <= current ? "border-kp-sun-deep bg-kp-sun" : "border-kp-stone-deep bg-kp-stone"
              }`}
            />
          </button>
        );
      })}
      <div
        className="pointer-events-none absolute bottom-[18px] left-0 flex w-14 sm:w-[72px] justify-center transition-transform duration-500 ease-out"
        style={{ transform: `translateX(${current * 100}%)` }}
        aria-hidden
      >
        <div key={currentStep} className="animate-kp-bounce">
          <AriCub mood={currentStep === "done" ? "cheer" : "idle"} className="kp-sticker h-[62px] w-[62px] sm:h-[72px] sm:w-[72px]" />
        </div>
      </div>
    </div>
  );
}
