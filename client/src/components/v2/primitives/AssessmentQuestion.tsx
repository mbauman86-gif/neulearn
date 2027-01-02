/**
 * AssessmentQuestion — renders a single assessment item from a lesson_instance.
 *
 * Tappable question types only ("choice", "yes_no", "number"). Typed questions with no
 * options never reach the kid path; LessonPage filters them out.
 *
 * A miss is never a dead end. The tile settles back, Ari says "Good try" and speaks the
 * hint, and the child picks again. When one tile is left, or after three misses, it glows
 * and Ari says "Let's do this one together." That tap moves on and is not an answer, so
 * it is reported through onTogether and never saved as an attempt.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import type { Countables } from "@shared/countables";
import { optionAnswerMatches, questionOptions } from "@shared/answerMatch";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import { COUNT_WITH_ME, GOOD_TRY, LETS_DO_IT_TOGETHER, RIGHT_AFTER_RETRY, RIGHT_ANSWER, DID_IT_TOGETHER } from "@/lib/childCopy";
import { AnswerTiles } from "./AnswerTiles";
import { CountingObjects } from "./CountingObjects";
import { KidButton } from "./KidButton";
import { CHARACTER_TAP_HINT, CharacterTapHint } from "./CharacterIcon";

const MISSES_BEFORE_TOGETHER = 3;

export interface AssessmentQuestionData {
  readonly questionId: string;
  readonly prompt: string;
  readonly type: "number" | "text" | "choice" | "yes_no";
  readonly options?: string[];
  readonly correctAnswer: string | number;
  readonly hint?: string;
  /** Objects to touch and count for a small sum. */
  readonly countables?: Countables;
  /** Round 6: a hands-on drag activity. */
  readonly activity?: import("@shared/handsOn").HandsOnActivity;
  /** Optional per-question presentation. "picture" renders the options as picture
   * tiles. A lesson-level presentation prop (below) can turn this on for all items. */
  readonly presentation?: "picture" | "default";
}

export interface AssessmentQuestionProps {
  readonly question: AssessmentQuestionData;
  /** Spoken before the prompt, for example "Your turn!" on the first question. */
  readonly lead?: string;
  /** Every real answer, right or not. The parent saves it and moves on when it is right. */
  readonly onSubmit: (answer: string, isCorrect: boolean) => void;
  /** The child tapped the glowing tile Ari helped with. Moves on, saves nothing. */
  readonly onTogether: () => void;
  /** Tiles already missed on this question, so help does not start it over. */
  readonly missed: ReadonlyArray<string>;
  /** Show the objects to count from the start. Otherwise they appear after a miss. */
  readonly countFromStart: boolean;
  /** Picture lean (visible adapting): render the options as picture tiles for the
   * whole lesson. Options stay tappable and narrated. */
  readonly presentation?: "picture" | null;
  /** Audio lean: after the prompt, auto-read each option aloud in sequence so a
   * child who leans on listening hears every choice without tapping each speaker. */
  readonly autoReadOptions?: boolean;
  /** Tap lean: enlarge the tap targets / number tiles. */
  readonly bigTargets?: boolean;
  /** Ari is showing something on top, so stay quiet. */
  readonly paused?: boolean;
  readonly characterPreReader?: boolean;
  readonly showCharacterHint?: boolean;
  readonly onCharacterHintShown?: () => void;
}

/** The tiles for a question. A number question without options shows 0 to 10. */
export function tilesFor(question: AssessmentQuestionData): string[] {
  const options = questionOptions(question);
  if (options.length === 0 && question.type === "number") return Array.from({ length: 11 }, (_, i) => String(i));
  return options;
}

const oneOf = (lines: ReadonlyArray<string>) => lines[Math.floor(Math.random() * lines.length)];

export function AssessmentQuestion({
  question, lead, onSubmit, onTogether, missed, countFromStart, presentation, autoReadOptions, bigTargets, paused = false, characterPreReader = false, showCharacterHint = false, onCharacterHintShown,
}: AssessmentQuestionProps) {
  const [showHint] = useState(showCharacterHint);
  const { speak, speakSequence, stop } = useNarration();
  const [right, setRight] = useState<string | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  const spokenFor = useRef<string | null>(null);

  const options = tilesFor(question);
  const isRight = useCallback(
    (option: string) => optionAnswerMatches(option, question.correctAnswer, options),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [question],
  );
  const answerTile = options.find(isRight) ?? null;
  const needsHelp = (misses: number) => misses > 0 && (options.length - misses <= 1 || misses >= MISSES_BEFORE_TOGETHER);
  const together = right === null && needsHelp(missed.length) ? answerTile : null;

  // Picture lean: render options as picture tiles (per-question flag or lesson-wide prop).
  const pictureMode = presentation === "picture" || question.presentation === "picture";
  const showCounting = !!question.countables && (countFromStart || missed.length > 0);

  // Speak the prompt the first time this question shows. Audio lean: then every option,
  // each one lighting up as it is read. Narration is additive here, it never replaces
  // the speakers on the tiles.
  useEffect(() => {
    if (paused || spokenFor.current === question.questionId) return;
    // Slight delay so the canvas-transition settles before audio fires.
    const t = window.setTimeout(() => {
      spokenFor.current = question.questionId;
      const before = lead ? [lead] : [];
      const after = together ? [LETS_DO_IT_TOGETHER] : countFromStart && question.countables ? [COUNT_WITH_ME] : [];
      const read = (autoReadOptions || characterPreReader) && !together ? options : [];
      const hint = characterPreReader && showHint && !together ? [CHARACTER_TAP_HINT] : [];
      if (characterPreReader && showHint) onCharacterHintShown?.();
      void speakSequence([...before, question.prompt, ...hint, ...read, ...after], {
        onLine: (i) => {
          const n = i - before.length - 1 - hint.length;
          setReading(n >= 0 && n < read.length ? n : null);
        },
      }).then(() => setReading(null));
    }, 250);
    return () => window.clearTimeout(t);
    // Once per question; everything else is derived from the question identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.questionId, paused]);

  function pick(option: string) {
    if (right !== null) return;
    stop();
    setReading(null);
    if (together) {
      setRight(option);
      playSound.right();
      speak(DID_IT_TOGETHER);
      onTogether();
      return;
    }
    if (isRight(option)) {
      setRight(option);
      playSound.right();
      speak(missed.length > 0 ? RIGHT_AFTER_RETRY : oneOf(RIGHT_ANSWER));
      onSubmit(option, true);
      return;
    }
    playSound.tryAgain();
    const lines = [oneOf(GOOD_TRY), question.hint ?? ""];
    if (needsHelp(missed.length + 1)) lines.push(LETS_DO_IT_TOGETHER);
    void speakSequence(lines);
    onSubmit(option, false);
  }

  return (
    <div className="flex w-full flex-col items-center gap-4 sm:gap-5" data-testid="v2-assessment-question" data-misses={missed.length}>
      <div className="flex max-w-3xl items-center gap-4 rounded-[36px] bg-kp-cream py-3 pl-3 pr-6 shadow-md">
        <KidButton
          label="Hear the question again"
          tone="speaker"
          onClick={() => characterPreReader && showHint ? void speakSequence([question.prompt, CHARACTER_TAP_HINT], { mode: "replay" }) : speak(question.prompt, "replay")}
          data-testid="v2-assessment-prompt-replay"
        >
          <Volume2 size={32} strokeWidth={2.6} aria-hidden />
        </KidButton>
        <p className="font-kp-learn text-[24px] sm:text-[34px] font-bold leading-tight text-kp-ink">{question.prompt}</p>
      </div>

      {showCounting && question.countables && <CountingObjects countables={question.countables} />}

      {characterPreReader && showHint && <CharacterTapHint />}

      <AnswerTiles
        characterIcons={characterPreReader}
        options={options}
        missed={missed}
        right={right}
        together={together}
        reading={reading}
        pictureMode={pictureMode}
        bigTargets={bigTargets ?? false}
        disabled={right !== null}
        onPick={pick}
      />
    </div>
  );
}
