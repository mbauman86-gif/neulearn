/**
 * SurpriseVisitor: a friendly island visitor that sometimes comes by after a child
 * finishes real work. A bird brings a small gift, or a turtle asks a picture riddle.
 * No score, no timer, no pressure. It can be ignored and leaves when the child taps it away.
 */
import { useEffect, useState } from "react";
import { Volume2, X } from "lucide-react";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import { KP } from "@/lib/kpColors";
import { Picture } from "../art/Pictures";

export type VisitorKind = "bird" | "turtle";

const RIDDLES: Array<{ say: string; answer: string; choices: string[] }> = [
  { say: "I have a shell and I walk very slowly. Who am I?", answer: "turtle", choices: ["bunny", "turtle", "bird"] },
  { say: "I say woof and I love to fetch a ball. Who am I?", answer: "dog", choices: ["cat", "fish", "dog"] },
  { say: "I am yellow, I swim, and I say quack. Who am I?", answer: "duck", choices: ["duck", "fox", "pig"] },
  { say: "I am red and crunchy and I grow on a tree. What am I?", answer: "apple", choices: ["ball", "apple", "star"] },
];

function Bird({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 100" className={className} aria-hidden focusable="false">
      <ellipse cx="58" cy="58" rx="36" ry="26" fill={KP.ocean} stroke={KP.ink} strokeWidth="3" />
      <circle cx="88" cy="38" r="18" fill={KP.ocean} stroke={KP.ink} strokeWidth="3" />
      <path d="M104 36 L118 42 L104 48Z" fill={KP.sun} stroke={KP.ink} strokeWidth="2" />
      <circle cx="92" cy="34" r="3.5" fill={KP.ink} />
      <path d="M30 56 Q50 40 70 58 Q50 70 30 56Z" fill={KP["ocean-light"]} />
      <path d="M22 62 L4 52 L10 70Z" fill={KP["ocean-deep"]} />
      <path d="M52 84 V94 M66 84 V94" stroke={KP["sun-deep"]} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

function Turtle({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 100" className={className} aria-hidden focusable="false">
      <ellipse cx="66" cy="58" rx="46" ry="30" fill={KP.leaf} stroke={KP.ink} strokeWidth="3" />
      <path d="M40 40 L66 30 L92 40 L92 66 L66 78 L40 66Z" fill={KP["leaf-mid"]} stroke={KP.ink} strokeWidth="2.5" />
      <circle cx="118" cy="52" r="15" fill={KP["leaf-light"]} stroke={KP.ink} strokeWidth="3" />
      <circle cx="122" cy="48" r="3" fill={KP.ink} />
      <ellipse cx="36" cy="84" rx="10" ry="6" fill={KP["leaf-light"]} stroke={KP.ink} strokeWidth="2.5" />
      <ellipse cx="92" cy="84" rx="10" ry="6" fill={KP["leaf-light"]} stroke={KP.ink} strokeWidth="2.5" />
    </svg>
  );
}

export function SurpriseVisitor({ kind, seed, onClose }: { kind: VisitorKind; seed: number; onClose: () => void }) {
  const { speak } = useNarration();
  const riddle = RIDDLES[Math.abs(seed) % RIDDLES.length];
  const [picked, setPicked] = useState<string | null>(null);
  const line =
    kind === "bird"
      ? "Hello! I brought you a little gift for working so hard. A shiny feather for your island!"
      : "Hello! I have a riddle for you, if you want to play. " + riddle.say;

  useEffect(() => {
    const t = window.setTimeout(() => speak(line), 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="absolute bottom-24 left-3 z-30 flex max-w-[92vw] items-end gap-2 sm:left-6 animate-kp-pop"
      data-testid="island-visitor"
      data-kind={kind}
    >
      <button type="button" onClick={() => speak(line, "replay")} aria-label="Hear the visitor" className="shrink-0" data-testid="island-visitor-hear">
        {kind === "bird" ? <Bird className="h-28 w-32 animate-kp-bob" /> : <Turtle className="h-28 w-36 animate-kp-bob" />}
      </button>
      <div className="relative rounded-[28px] bg-kp-cream p-3 pr-16 shadow-lg">
        <button
          type="button"
          onClick={onClose}
          aria-label="Wave goodbye"
          data-testid="island-visitor-close"
          className="absolute right-2 top-2 flex h-12 w-12 items-center justify-center rounded-full bg-kp-sand text-kp-ink"
        >
          <X size={26} strokeWidth={3} aria-hidden />
        </button>
        {kind === "bird" ? (
          <div className="flex items-center gap-2" data-testid="island-visitor-gift">
            <svg viewBox="0 0 60 100" className="h-20 w-12 animate-kp-sway" aria-hidden>
              <path d="M30 4 Q56 30 40 70 Q34 86 30 96 Q26 86 20 70 Q4 30 30 4Z" fill={KP.berry} stroke={KP.ink} strokeWidth="3" />
              <path d="M30 10 V94" stroke={KP.cream} strokeWidth="3" />
            </svg>
            <Volume2 className="text-kp-ocean-deep" size={28} aria-hidden />
          </div>
        ) : (
          <div className="flex gap-2" data-testid="island-visitor-riddle">
            {riddle.choices.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                data-testid={"island-riddle-" + c}
                onClick={() => {
                  setPicked(c);
                  playSound.pop();
                  speak(c === riddle.answer ? "Yes! You solved my riddle. Thank you for playing!" : "Good thinking! The answer is " + riddle.answer + ". Thanks for playing with me!");
                }}
                className={
                  "flex h-[76px] w-[76px] items-center justify-center rounded-[22px] border-b-[6px] p-2 " +
                  (picked === c ? (c === riddle.answer ? "bg-kp-leaf border-kp-leaf-mid" : "bg-kp-sand border-kp-sand-deep") : "bg-white border-kp-sand-deep")
                }
              >
                {c === "turtle" ? <Turtle /> : c === "bird" ? <Bird /> : <Picture name={c} />}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Which visitor, if any, comes by on this return home. Steady, about every other return. */
export function visitorFor(finishedLessons: number): VisitorKind | null {
  if (finishedLessons <= 0) return null;
  if (finishedLessons % 2 === 0) return null;
  return finishedLessons % 4 === 1 ? "bird" : "turtle";
}
