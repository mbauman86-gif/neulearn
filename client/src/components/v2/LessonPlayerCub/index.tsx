/**
 * LessonPlayerCub — the kid lesson, inside the place it belongs to.
 *
 * One canvas that changes as Ari hops along the stepping stones: Goal, Show, Try, Check,
 * Done. Goal and Show live here and speak by themselves. Try, Check and Done come in as
 * children from the page, which owns the data. See README.md.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Volume2 } from "lucide-react";
import type { PlaceSubject } from "@shared/places";
import { useNarration } from "@/lib/useNarration";
import { hasPicture, Picture } from "../art/Pictures";
import { AriCub } from "../primitives/AriCub";
import { BreakButton } from "../primitives/BreakButton";
import { FaithLensButton, type FaithLensContent, type FaithMode } from "../primitives/FaithLensButton";
import { KidButton } from "../primitives/KidButton";
import { ProgressChip, type LessonStep } from "../primitives/ProgressChip";
import { ReadyAdvanceButton } from "../primitives/ReadyAdvanceButton";
import { StuckButton } from "../primitives/StuckButton";
import { LessonBackdrop } from "./LessonBackdrop";
import { OlderLessonVisual } from "./OlderLessonVisual";

export interface ShowStep {
  readonly instruction: string;
  readonly visual?: string;
}

export interface LessonPlayerCubProps {
  readonly subject: PlaceSubject;
  /** Kid name of the skill, "Find rhyming words". */
  readonly title: string;
  /** Name of the big picture beside the goal (art/Pictures). */
  readonly picture: string;
  /** Set for children in grade 5 and up. Absent keeps the original picture. */
  readonly olderKidVisual?: { readonly skillName: string };
  /** "Today you will learn to ..." */
  readonly goal: string;
  /** What Ari shows: a word about it, the example, its steps, and how it ends. */
  readonly show: { readonly intro: string; readonly problem: string; readonly steps: ReadonlyArray<ShowStep>; readonly answer: string };
  readonly currentStep: LessonStep;
  readonly onStepTap?: (step: LessonStep) => void;
  readonly faithLens: FaithLensContent | null;
  readonly faithMode: FaithMode;
  /** The child raised a hand. */
  readonly onStuck: () => void;
  readonly onBreak: () => void;
  readonly onAdvance: () => void;
  /** The arrow hides while questions are waiting, so nobody skips by accident. */
  readonly showAdvance: boolean;
  /** Something on top is speaking, so stay quiet. */
  readonly paused?: boolean;
  /** Try, Check and Done. */
  readonly children?: ReactNode;
}

/** A number, a letter or a picture for one step. */
function StepVisual({ visual }: { visual: string }) {
  const text = visual.trim();
  if (hasPicture(text)) return <Picture name={text} className="h-20 w-20 sm:h-28 sm:w-28" />;
  const amount = /^\d{1,2}$/.test(text) ? Number(text) : 0;
  return (
    <span className="flex flex-col items-center gap-1">
      <span className={`font-kp-learn font-bold leading-none ${text.length > 4 ? "text-[30px]" : "text-[52px] sm:text-[72px]"}`}>{text}</span>
      {amount > 0 && amount <= 10 && (
        <span className="flex max-w-[130px] flex-wrap justify-center gap-0.5">
          {Array.from({ length: amount }, (_, i) => <Picture key={i} name="apple" className="h-6 w-6 sm:h-8 sm:w-8" />)}
        </span>
      )}
    </span>
  );
}

function GoalStep({ title, picture, goal, onHear, subject, olderKidVisual }: { title: string; picture: string; goal: string; onHear: () => void; subject?: PlaceSubject; olderKidVisual?: { readonly skillName: string } }) {
  const { isTalking } = useNarration();
  return (
    <div className="flex flex-col items-center gap-4 sm:gap-6" data-testid="v2-lesson-goal">
      <div className="flex items-end justify-center">
        <AriCub mood={isTalking ? "talk" : "wave"} className="kp-sticker h-40 w-40 sm:h-64 sm:w-64" />
        {olderKidVisual && subject ? (
          <OlderLessonVisual subject={subject} skillName={olderKidVisual.skillName} />
        ) : (
        <div className="h-48 w-48 sm:h-72 sm:w-72 rounded-full border-b-[10px] border-kp-sun-deep bg-kp-cream p-8 sm:p-12 shadow-xl animate-kp-pop">
          <Picture name={picture} />
        </div>
        )}
      </div>
      <div className="flex max-w-3xl items-center gap-4 rounded-[36px] bg-kp-cream py-4 pl-4 pr-7 shadow-md">
        <KidButton label="Hear the goal again" tone="speaker" onClick={onHear} data-testid="v2-goal-replay">
          <Volume2 size={32} strokeWidth={2.6} aria-hidden />
        </KidButton>
        <div>
          <h1 className="font-kp text-[28px] sm:text-[36px] font-extrabold leading-tight text-kp-ink">{title}</h1>
          <p className="font-kp-learn text-[20px] leading-snug text-kp-ink">{goal}</p>
        </div>
      </div>
    </div>
  );
}

function ShowSteps({ show, active, onHearStep, onHearAll }: {
  show: LessonPlayerCubProps["show"]; active: number; onHearStep: (i: number) => void; onHearAll: () => void;
}) {
  const { isTalking } = useNarration();
  const now = active >= 0 && active < show.steps.length ? show.steps[active].instruction : active >= show.steps.length ? show.answer : show.problem;
  return (
    <div className="flex w-full flex-col items-center gap-5 sm:gap-7" data-testid="v2-lesson-show" data-active={active}>
      <div className="flex max-w-3xl items-center gap-4 rounded-[36px] bg-kp-cream py-3 pl-3 pr-7 shadow-md">
        <KidButton label="Show me again" tone="speaker" onClick={onHearAll} data-testid="v2-show-replay">
          <Volume2 size={32} strokeWidth={2.6} aria-hidden />
        </KidButton>
        <p className="font-kp-learn text-[22px] sm:text-[28px] font-bold leading-tight text-kp-ink">{now}</p>
      </div>
      <div className="flex max-w-5xl flex-wrap items-center justify-center gap-5 sm:gap-8">
        {show.steps.map((step, i) => {
          const lit = i === active;
          const seen = i < active;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onHearStep(i)}
              aria-label={step.instruction}
              className={`flex min-h-[132px] min-w-[132px] items-center justify-center rounded-[32px] border-b-[8px] p-4 text-kp-ink shadow-md transition-transform duration-300 sm:min-h-[190px] sm:min-w-[190px] ${
                lit ? "scale-105 border-kp-sun-deep bg-kp-sun-light ring-8 ring-kp-sun" : seen ? "border-kp-leaf-mid bg-kp-leaf-light" : "border-kp-sand-deep bg-kp-cream"
              }`}
              data-testid={`v2-show-step-${i}`}
            >
              <StepVisual visual={step.visual?.trim() || String(i + 1)} />
            </button>
          );
        })}
      </div>
      <AriCub mood={isTalking ? "talk" : "cheer"} className="kp-sticker h-32 w-32 sm:h-44 sm:w-44" />
    </div>
  );
}

export function LessonPlayerCub(props: LessonPlayerCubProps) {
  const { subject, title, picture, goal, show, currentStep, faithLens, showAdvance, paused = false, children } = props;
  const { speak, speakSequence, isTalking } = useNarration();
  const [active, setActive] = useState(-1);
  const playedFor = useRef<string | null>(null);

  const playShow = (mode: "auto" | "replay") => {
    setActive(-1);
    // By itself Ari keeps the talking short, so the pictures start soon. "Show me again"
    // says all of it.
    const intro = mode === "auto" ? (show.intro.match(/^(?:[^.!?]+[.!?]+\s*){1,2}/)?.[0] ?? show.intro).trim() : show.intro;
    const before = [intro, show.problem].filter((l) => l.trim());
    const lines = [...before, ...show.steps.map((s) => s.instruction), show.answer].filter((l) => l.trim());
    void speakSequence(lines, { mode, onLine: (i) => setActive(i - before.length) }).then((heard) => {
      if (heard) setActive(show.steps.length);
    });
  };

  // Goal and Show speak by themselves the first time each is shown.
  useEffect(() => {
    if (paused || (currentStep !== "goal" && currentStep !== "show")) {
      if (!paused) playedFor.current = null;
      return;
    }
    if (playedFor.current === currentStep) return;
    const t = window.setTimeout(() => {
      playedFor.current = currentStep;
      if (currentStep === "goal") speak(goal);
      else playShow("auto");
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, paused, goal]);

  return (
    <div className="kp-root relative flex min-h-[100dvh] flex-col font-kp text-kp-ink" data-testid="v2-lesson-player-cub" data-step={currentStep}>
      <LessonBackdrop subject={subject} />
      {currentStep !== "done" && (
        <header className="lesson-header relative z-20 flex items-start justify-between px-[3px] pt-2 sm:px-6" data-testid="v2-lesson-header">
          <ProgressChip currentStep={currentStep} onStepTap={props.onStepTap} />
          {faithLens && (
            <div className="lesson-header-faith shrink-0 pt-2">
              <FaithLensButton
                content={faithLens}
                mode={props.faithMode}
                size="kid"
                onOpen={() => void speakSequence([faithLens.scripture, faithLens.tieIn])}
              />
            </div>
          )}
        </header>
      )}

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 py-3" aria-label="Lesson">
        {currentStep === "goal" ? (
          <GoalStep title={title} picture={picture} goal={goal} onHear={() => speak(goal, "replay")} subject={props.olderKidVisual ? subject : undefined} olderKidVisual={props.olderKidVisual} />
        ) : currentStep === "show" ? (
          <ShowSteps
            show={show}
            active={active}
            onHearStep={(i) => {
              setActive(i);
              speak(show.steps[i].instruction, "replay");
            }}
            onHearAll={() => playShow("replay")}
          />
        ) : (
          children
        )}
      </main>

      {currentStep !== "done" && (
        <footer className="relative z-20 flex min-h-[112px] items-end justify-between px-4 pb-4 sm:px-6">
          <div className="flex gap-4">
            <StuckButton onClick={props.onStuck} />
            <BreakButton onClick={props.onBreak} />
          </div>
          {showAdvance && <ReadyAdvanceButton onClick={props.onAdvance} inviting={!isTalking} />}
        </footer>
      )}
    </div>
  );
}
