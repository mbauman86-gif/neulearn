/**
 * Celebration: every finished activity gets one of four, never the same twice in a row.
 * Up to 3.5 seconds, tap to skip. With reduced motion the final picture simply fades in,
 * because every moving piece ends at its resting place.
 */
import { useEffect, useRef } from "react";
import { KP } from "@/lib/kpColors";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import type { CelebrationKind } from "@/lib/playMemory";
import { AriCub } from "./AriCub";

const CELEBRATION_MS = 3500;

// Resting places in percent of the screen, kept clear of Ari in the middle.
const SPOTS: Array<[number, number]> = [
  [8, 16], [22, 34], [12, 58], [36, 12], [63, 11], [77, 32], [90, 18], [90, 55], [50, 8],
];
// Beside the stars and the treasure, never on them.
const EDGE_SPOTS: Array<[number, number]> = [[8, 14], [20, 34], [8, 54], [19, 76], [92, 14], [80, 34], [92, 54], [81, 76]];

const PETALS = [KP.pink, KP["coral-light"], KP["berry-light"], KP.sun];
const WINGS = [KP.berry, KP.coral, KP.sun, KP.ocean];

function Piece({ kind, i }: { kind: CelebrationKind; i: number }) {
  const color = (kind === "petals" ? PETALS : WINGS)[i % 4];
  switch (kind) {
    case "petals":
      return (
        <svg viewBox="0 0 60 60" className="w-14 h-14 sm:w-20 sm:h-20">
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="30" cy="15" rx="9" ry="13" fill={color} transform={`rotate(${a} 30 30)`} />
          ))}
          <circle cx="30" cy="30" r="7" fill={KP["sun-deep"]} />
        </svg>
      );
    case "butterflies":
      return (
        <svg viewBox="0 0 60 50" className="w-16 h-14 sm:w-24 sm:h-20">
          <path d="M30 26 Q6 -6 3 13 Q2 29 30 28Z M30 26 Q54 -6 57 13 Q58 29 30 28Z" fill={color} />
          <path d="M30 28 Q8 34 14 44 Q22 50 30 30Z M30 28 Q52 34 46 44 Q38 50 30 30Z" fill={KP.cream} />
          <ellipse cx="30" cy="27" rx="3" ry="12" fill={KP.ink} />
        </svg>
      );
    case "lanterns":
      return (
        <svg viewBox="0 0 50 70" className="w-14 h-20 sm:w-20 sm:h-28">
          <circle cx="25" cy="30" r="25" fill={KP["sun-light"]} opacity="0.6" />
          <path d="M9 12 H41 Q48 32 38 50 H12 Q2 32 9 12Z" fill={color} />
          <path d="M20 12 Q14 32 20 50 H30 Q36 32 30 12Z" fill={KP.cream} opacity="0.55" />
          <rect x="13" y="7" width="24" height="6" rx="3" fill={KP["bark-deep"]} />
          <rect x="13" y="49" width="24" height="6" rx="3" fill={KP["bark-deep"]} />
          <path d="M25 55 V67" stroke={KP["sun-deep"]} strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case "dance":
      return i % 2 ? (
        <svg viewBox="0 0 50 60" className="w-12 h-14 sm:w-16 sm:h-20">
          <path d="M18 48 V12 L42 6 V42" stroke={KP.ink} strokeWidth="6" fill="none" strokeLinejoin="round" />
          <ellipse cx="12" cy="49" rx="9" ry="7" fill={color} />
          <ellipse cx="36" cy="43" rx="9" ry="7" fill={color} />
        </svg>
      ) : (
        <svg viewBox="0 0 100 100" className="w-14 h-14 sm:w-20 sm:h-20">
          <path d="M50 9 L62 36 L91 39 L69 58 L76 88 L50 72 L24 88 L31 58 L9 39 L38 36Z" fill={color} stroke={color} strokeWidth="6" strokeLinejoin="round" />
        </svg>
      );
  }
}

const MOVES: Record<CelebrationKind, string> = {
  petals: "animate-kp-fall",
  butterflies: "animate-kp-flutter",
  lanterns: "animate-kp-rise",
  dance: "animate-kp-pop",
};

/** Only the moving pieces, for screens that have their own middle. */
export function CelebrationShow({ kind, edges = false }: { kind: CelebrationKind; edges?: boolean }) {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
      {(edges ? EDGE_SPOTS : SPOTS).map(([x, y], i) => (
        <div key={i} className="absolute" style={{ left: `${x}%`, top: `${y}%`, transform: "translate(-50%, -50%)" }}>
          <div className={MOVES[kind]} style={{ animationDelay: `${(i % 5) * 110}ms` }}>
            <Piece kind={kind} i={i} />
          </div>
        </div>
      ))}
    </div>
  );
}

export interface CelebrationProps {
  readonly kind: CelebrationKind;
  /** What really happened, for example "You kept trying." */
  readonly line: string;
  readonly onDone: () => void;
}

export function Celebration({ kind, line, onDone }: CelebrationProps) {
  const { speak } = useNarration();
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    playSound.finish();
    const talk = window.setTimeout(() => speak(line), 650);
    const end = window.setTimeout(() => doneRef.current(), CELEBRATION_MS);
    return () => {
      window.clearTimeout(talk);
      window.clearTimeout(end);
    };
  }, [line, speak]);

  return (
    <button
      type="button"
      onClick={onDone}
      aria-label="Keep going"
      className="fixed inset-0 z-40 w-full flex flex-col items-center justify-center gap-4 px-6"
      data-testid="v2-celebration"
      data-kind={kind}
    >
      <CelebrationShow kind={kind} />
      <AriCub mood={kind === "lanterns" ? "hug" : "cheer"} className={`relative w-60 h-60 sm:w-80 sm:h-80 ${kind === "dance" ? "animate-kp-sway" : ""}`} />
      <span className="relative max-w-2xl rounded-[36px] bg-kp-cream px-8 py-4 font-kp font-extrabold text-[28px] sm:text-[36px] leading-tight text-kp-ink shadow-lg">
        {line}
      </span>
    </button>
  );
}
