/**
 * AssessmentQuestion — renders a single assessment item from a lesson_instance.
 *
 * Supports the existing question types from `LessonInstanceAssessment.questions`:
 *   - "choice": tap one of N option cards
 *   - "yes_no": tap Yes or No
 *   - "number": tap one of small numeric tiles (0-10)
 *   - "text": (TODO) voice + free-text input — dictation route lands separately
 *
 * Calls `onSubmit(answer, isCorrect)` so the parent route can POST the attempt to the
 * server and advance / intervene accordingly.
 *
 * Visual fidelity: cream-raised tap cards with generous padding. NEVER bright red on
 * incorrect — flash a brief muted-terracotta tone, then let the parent route decide
 * what happens next. No shame.
 */
import { useEffect, useRef, useState } from "react";
import { Check, X, Volume2 } from "lucide-react";
import { useNarration } from "@/lib/useNarration";

export interface AssessmentQuestionData {
  readonly questionId: string;
  readonly prompt: string;
  readonly type: "number" | "text" | "choice" | "yes_no";
  readonly options?: ReadonlyArray<string>;
  readonly correctAnswer: string | number;
  readonly hint?: string;
  /** Optional per-question presentation. "picture" renders the options as picture
   * tiles. A lesson-level presentation prop (below) can turn this on for all items. */
  readonly presentation?: "picture" | "default";
}

export interface AssessmentQuestionProps {
  readonly question: AssessmentQuestionData;
  /** Called when the kid submits an answer. parent posts the attempt + advances. */
  readonly onSubmit: (answer: string, isCorrect: boolean) => void;
  /** Disables interaction (e.g. while the parent is submitting the previous attempt). */
  readonly disabled?: boolean;
  /** Picture lean (visible adapting): render the options as picture tiles for the
   * whole lesson. Options stay tappable and narrated. */
  readonly presentation?: "picture" | null;
  /** Audio lean: after the prompt, auto-read each option aloud in sequence so a
   * child who leans on listening hears every choice without tapping each speaker. */
  readonly autoReadOptions?: boolean;
  /** Tap lean: enlarge the tap targets / number tiles. */
  readonly bigTargets?: boolean;
}

// A small, narrated picture for an option value (picture lean). Numbers become a
// row of dots under the numeral; single letters show as a big glyph; a few common
// words map to an emoji. Everything else keeps the word. Decorative only (aria
// hidden) because the option button already carries the text + speaker.
function OptionPicture({ value }: { value: string }) {
  const trimmed = value.trim();
  const asNum = Number(trimmed);
  if (/^\d+$/.test(trimmed) && Number.isFinite(asNum) && asNum >= 0 && asNum <= 20) {
    return (
      <span className="flex flex-col items-center gap-1" aria-hidden>
        <span className="text-[34px] leading-none font-bold">{trimmed}</span>
        <span className="flex flex-wrap justify-center gap-1 max-w-[7rem]">
          {Array.from({ length: asNum }).map((_, i) => (
            <span key={i} className="w-2.5 h-2.5 rounded-full bg-nl-amber-500 inline-block" />
          ))}
        </span>
      </span>
    );
  }
  if (trimmed.length === 1 && /[a-zA-Z]/.test(trimmed)) {
    return (
      <span className="text-[40px] leading-none font-bold" aria-hidden>
        {trimmed.toUpperCase()}
      </span>
    );
  }
  const emoji = WORD_EMOJI[trimmed.toLowerCase()];
  if (emoji) {
    return (
      <span className="text-[40px] leading-none" aria-hidden>
        {emoji}
      </span>
    );
  }
  return (
    <span className="text-[30px] leading-tight font-bold text-center" aria-hidden>
      {trimmed}
    </span>
  );
}

const WORD_EMOJI: Readonly<Record<string, string>> = {
  cat: "🐱", hat: "🎩", dog: "🐶", sun: "☀️", pig: "🐷", bed: "🛏️", cup: "🥤",
  puppy: "🐶", kitten: "🐱", bunny: "🐰", small: "🐭", big: "🐘", tall: "🦒",
  fast: "🐆", apple: "🍎", star: "⭐", heart: "❤️", tree: "🌳", fish: "🐟",
};

function normalize(answer: unknown): string {
  if (answer === null || answer === undefined) return "";
  return String(answer).trim().toLowerCase();
}

export function AssessmentQuestion({
  question,
  onSubmit,
  disabled,
  presentation,
  autoReadOptions,
  bigTargets,
}: AssessmentQuestionProps) {
  const [submittedAnswer, setSubmittedAnswer] = useState<string | null>(null);
  const [submittedCorrect, setSubmittedCorrect] = useState<boolean | null>(null);
  const { speak: play } = useNarration();
  const promptPlayedFor = useRef<string | null>(null);

  // Picture lean: render options as picture tiles (per-question flag or lesson-wide prop).
  const pictureMode = presentation === "picture" || question.presentation === "picture";

  // Auto-play the prompt the first time this question shows. Critical for non-readers:
  // they hear the question without needing to decode it. Tapping the prompt or its
  // speaker icon replays it.
  useEffect(() => {
    if (promptPlayedFor.current !== question.questionId) {
      promptPlayedFor.current = question.questionId;
      // Slight delay so the canvas-transition settles before audio fires.
      const t = window.setTimeout(() => play(question.prompt), 250);
      return () => window.clearTimeout(t);
    }
  }, [question.questionId, question.prompt, play]);

  // Build the candidate options list from the question type.
  const options: string[] = (() => {
    if (question.type === "yes_no") return ["Yes", "No"];
    if (question.type === "number" && !question.options) {
      return ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
    }
    return [...(question.options ?? [])];
  })();

  // Audio lean: after the prompt, read each option aloud in sequence. Staggered so
  // each one finishes before the next begins. Narration is additive here, it never
  // replaces the prompt narration or the per-option speaker buttons.
  useEffect(() => {
    if (!autoReadOptions || options.length === 0) return;
    const timers = options.map((opt, i) =>
      window.setTimeout(() => play(opt), 1400 + i * 1800),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
    // Re-run per question only; options are derived from the question identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.questionId, autoReadOptions]);

  function handle(answer: string) {
    if (disabled || submittedAnswer !== null) return;
    const isCorrect = normalize(answer) === normalize(question.correctAnswer);
    setSubmittedAnswer(answer);
    setSubmittedCorrect(isCorrect);
    onSubmit(answer, isCorrect);
  }

  return (
    <div
      className="flex flex-col items-center gap-6 w-full max-w-xl"
      data-testid="v2-assessment-question"
    >
      <div className="flex items-start gap-3 max-w-[32ch]">
        <button
          type="button"
          onClick={() => play(question.prompt, "replay")}
          className="mt-1 shrink-0 w-9 h-9 rounded-full bg-nl-amber-500/10 flex items-center justify-center text-nl-amber-500 hover:bg-nl-amber-500/20 transition-colors"
          aria-label="Hear the question again"
          data-testid="v2-assessment-prompt-replay"
        >
          <Volume2 size={18} />
        </button>
        <p
          className="font-nl-reading text-[24px] sm:text-[28px] leading-relaxed text-nl-ink text-center cursor-pointer select-none"
          style={{ wordSpacing: "0.05em", letterSpacing: "0.01em" }}
          onClick={() => play(question.prompt, "replay")}
        >
          {question.prompt}
        </p>
      </div>

      {options.length > 0 && (
        <div
          className={`grid gap-3 w-full ${
            options.length <= 3 ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-3"
          }`}
        >
          {options.map((opt, i) => {
            const isThisSubmitted = submittedAnswer === opt;
            const showCorrect = isThisSubmitted && submittedCorrect === true;
            const showWrong = isThisSubmitted && submittedCorrect === false;
            const isOtherSubmitted = submittedAnswer !== null && !isThisSubmitted;

            const sizeClass = pictureMode
              ? "px-6 py-6 min-h-[8rem] text-[20px] sm:text-[22px]"
              : bigTargets
                ? "px-8 py-8 min-h-[6rem] text-[24px] sm:text-[28px]"
                : "px-6 py-5 text-[20px] sm:text-[22px]";
            const baseClass =
              `relative bg-nl-raised border-2 rounded-[1.5rem] ${sizeClass} font-nl-reading font-medium text-nl-ink transition-all hover:scale-[1.02] active:scale-[0.98] disabled:cursor-not-allowed`;

            const stateClass = showCorrect
              ? "border-nl-moss-500 bg-nl-moss-500/10"
              : showWrong
                ? "border-nl-error bg-nl-error/10"
                : isOtherSubmitted
                  ? "border-black/5 opacity-50"
                  : "border-black/5 hover:border-nl-amber-500/40";

            return (
              <div key={`${opt}-${i}`} className="relative">
                <button
                  type="button"
                  onClick={() => handle(opt)}
                  disabled={disabled || submittedAnswer !== null}
                  className={`${baseClass} ${stateClass} pl-14`}
                  data-testid={`v2-assessment-option-${i}`}
                  data-presentation={pictureMode ? "picture" : "default"}
                >
                  {pictureMode ? (
                    <span className="flex flex-col items-center gap-2">
                      <OptionPicture value={opt} />
                      <span className="block text-[16px] text-nl-ink-secondary">{opt}</span>
                    </span>
                  ) : (
                    <span className="block">{opt}</span>
                  )}
                  {showCorrect && (
                    <Check
                      size={20}
                      className="absolute top-2 right-2 text-nl-moss-500"
                      aria-label="Correct"
                    />
                  )}
                  {showWrong && (
                    <X
                      size={20}
                      className="absolute top-2 right-2 text-nl-error"
                      aria-label="Not quite"
                    />
                  )}
                </button>
                {/* Speaker icon — tap to hear the option without committing. Sits on
                    top of the option button (its own click target). Critical for
                    non-readers who need to hear each choice before picking. */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    play(opt, "replay");
                  }}
                  disabled={disabled}
                  className="absolute top-1/2 -translate-y-1/2 left-3 w-9 h-9 rounded-full bg-nl-amber-500/10 hover:bg-nl-amber-500/25 flex items-center justify-center text-nl-amber-500 transition-colors"
                  aria-label={`Hear option: ${opt}`}
                  data-testid={`v2-assessment-option-${i}-speaker`}
                >
                  <Volume2 size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Text input for "text" questions — minimal placeholder, voice input lands later. */}
      {question.type === "text" && (
        <input
          type="text"
          disabled={disabled || submittedAnswer !== null}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.currentTarget.value.trim()) {
              handle(e.currentTarget.value.trim());
            }
          }}
          placeholder="Type your answer and press Enter"
          className="w-full max-w-md px-4 py-3 rounded-xl border-2 border-black/10 bg-nl-raised font-nl-reading text-[20px] focus:outline-none focus:border-nl-amber-500"
          data-testid="v2-assessment-text-input"
        />
      )}

      {submittedAnswer !== null && question.hint && submittedCorrect === false && (
        <p className="font-nl-reading italic text-[16px] text-nl-ink-secondary text-center max-w-[40ch]">
          Hint: {question.hint}
        </p>
      )}
    </div>
  );
}
