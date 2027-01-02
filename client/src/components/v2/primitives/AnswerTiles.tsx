/**
 * AnswerTiles: the chunky tiles a child taps to answer. Shared by lessons and the
 * beat-your-best round, so an answer looks and works the same everywhere.
 *
 *  - A number, a letter or a picture answers in one tap. A speaker tab under the tile
 *    says it without answering.
 *  - Words only: the first tap reads the tile aloud, the second picks it, so a child who
 *    cannot read never guesses blind.
 *  - A missed tile settles back and fades to sand. Never red, never a cross.
 */
import { useEffect, useState } from "react";
import { Check, Volume2 } from "lucide-react";
import { useNarration } from "@/lib/useNarration";
import { TAP_AGAIN_TO_PICK } from "@/lib/childCopy";
import { playSound } from "@/lib/playSounds";
import { hasPicture, Picture } from "../art/Pictures";
import { CharacterIcon } from "./CharacterIcon";

export interface AnswerTilesProps {
  readonly options: ReadonlyArray<string>;
  readonly missed: ReadonlyArray<string>;
  /** The tile the child got right. */
  readonly right: string | null;
  /** The tile to do together, glowing. */
  readonly together: string | null;
  /** The tile being read aloud now. */
  readonly reading: number | null;
  readonly pictureMode: boolean;
  readonly bigTargets: boolean;
  readonly disabled: boolean;
  readonly onPick: (option: string) => void;
  readonly characterIcons?: boolean;
}

const isNumber = (value: string) => /^\d{1,3}$/.test(value.trim());
const isLetter = (value: string) => /^[a-z]$/i.test(value.trim());

function Dots({ count }: { count: number }) {
  return (
    <span className="flex flex-wrap justify-center gap-1 max-w-[132px]" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={`rounded-full bg-kp-coral ${count > 10 ? "w-2.5 h-2.5" : "w-4 h-4"}`} />
      ))}
    </span>
  );
}

export function AnswerTiles({
  options, missed, right, together, reading, pictureMode, bigTargets, disabled, onPick, characterIcons = false,
}: AnswerTilesProps) {
  const { speak, speakSequence } = useNarration();
  const [armed, setArmed] = useState<string | null>(null);
  const key = options.join("|");
  useEffect(() => setArmed(null), [key, missed.length]);

  const many = options.length > 4;
  const longest = Math.max(...options.map((o) => o.length));
  const sentences = longest > 14;
  const baseColumns = many
    ? "grid-cols-4 sm:grid-cols-6"
    : sentences
      ? "grid-cols-1 sm:grid-cols-2"
      : options.length === 2 || options.length === 4
        ? "grid-cols-2"
        : "grid-cols-3";
  const columns = characterIcons ? "grid-cols-1 sm:grid-cols-2" : baseColumns;
  const text = characterIcons ? "" : sentences ? "text-[24px] sm:text-[28px] leading-snug" : longest > 5 ? "text-[30px] sm:text-[42px]" : "text-[48px] sm:text-[60px]";
  const baseHeight = many
    ? "min-h-[72px]"
    : sentences
      ? bigTargets ? "min-h-[124px]" : "min-h-[96px]"
      : bigTargets ? "min-h-[156px] sm:min-h-[176px]" : "min-h-[116px] sm:min-h-[148px]";

  const height = characterIcons ? "min-h-[76px] sm:min-h-[104px] !flex-row !justify-start" : baseHeight;
  return (
    <div className={`grid gap-4 w-full ${columns} ${sentences || characterIcons ? "max-w-3xl" : bigTargets ? "max-w-3xl" : "max-w-2xl"}`}>
      {options.map((option, i) => {
        const drawn = !characterIcons && pictureMode && hasPicture(option);
        const oneTap = isNumber(option) || isLetter(option) || drawn;
        const isMissed = missed.includes(option);
        const isRight = right === option;
        const isTogether = together === option;
        const isArmed = armed === option;
        const faded = isMissed || (right !== null && !isRight) || (together !== null && !isTogether);

        const handleTap = () => {
          if (oneTap || isArmed || isTogether) {
            onPick(option);
            return;
          }
          setArmed(option);
          playSound.pop();
          void speakSequence([option, TAP_AGAIN_TO_PICK]);
        };

        const look = isRight
          ? "bg-kp-leaf border-kp-leaf-mid"
          : isTogether
            ? "bg-kp-sun border-kp-sun-deep ring-8 ring-kp-sun-light"
            : isMissed
              ? "bg-kp-sand border-kp-sand-deep opacity-60"
              : isArmed || reading === i
                ? "bg-kp-sun-light border-kp-sun-deep ring-4 ring-kp-sun"
                : faded
                  ? "bg-kp-cream border-kp-sand-deep opacity-60"
                  : "bg-kp-cream border-kp-sand-deep";

        return (
          <div key={`${option}-${i}`} className={`relative flex flex-col ${isRight ? "animate-kp-bounce" : ""}`}>
            {isTogether && !isRight && (
              <span className="absolute -inset-3 rounded-[40px] bg-kp-sun-light animate-kp-glow" aria-hidden />
            )}
            <button
              type="button"
              onClick={handleTap}
              disabled={disabled || isMissed || right !== null || (together !== null && !isTogether)}
              aria-label={oneTap || isArmed ? option : `${option}. Tap to hear, tap again to pick.`}
              className={`relative w-full flex-1 rounded-[28px] border-b-[8px] px-3 py-3 font-kp-learn font-bold text-kp-ink shadow-md transition-transform active:translate-y-1 flex flex-col items-center justify-center gap-1 ${height} ${text} ${look} ${oneTap && !many ? "rounded-b-none border-b-0" : ""}`}
              data-testid={`v2-assessment-option-${i}`}
              data-presentation={pictureMode || characterIcons ? "picture" : "default"}
              data-state={isRight ? "right" : isTogether ? "together" : isMissed ? "missed" : isArmed ? "armed" : "idle"}
            >
              {characterIcons && <CharacterIcon option={option} className="mr-3 h-14 w-14 sm:h-20 sm:w-20" />}
              {drawn && <Picture name={option} className="w-20 h-20 sm:w-28 sm:h-28" />}
              <span className={characterIcons ? "flex-1 pr-8 text-left text-[21px] sm:text-[28px] leading-snug" : drawn ? "text-[26px] sm:text-[30px]" : sentences ? "px-8 text-center" : "text-center"}>{option}</span>
              {pictureMode && isNumber(option) && Number(option) <= 20 && <Dots count={Number(option)} />}
              {!oneTap && !isMissed && (
                <span className="absolute top-2 right-3 text-kp-ocean-deep" aria-hidden>
                  {isArmed ? <Check size={28} strokeWidth={3.5} className="text-kp-leaf-deep" /> : <Volume2 size={24} strokeWidth={2.6} />}
                </span>
              )}
            </button>
            {oneTap && !many && (
              <button
                type="button"
                onClick={() => speak(option, "replay")}
                aria-label={`Hear: ${option}`}
                className={`relative h-16 w-full rounded-b-[28px] border-b-[6px] border-kp-ink/40 bg-kp-ocean-deep text-white flex items-center justify-center shadow-md transition-transform active:translate-y-0.5 ${faded ? "opacity-60" : ""}`}
                data-testid={`v2-assessment-option-${i}-speaker`}
              >
                <Volume2 size={28} strokeWidth={2.6} aria-hidden />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
