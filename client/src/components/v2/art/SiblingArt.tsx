/** Pictures for sibling challenges: the island button, race and team choices, and preset cheers. */
import { KP } from "@/lib/kpColors";
import type { CheerId } from "@shared/sibling";

const Face = ({ cx, cy, r, fill }: { cx: number; cy: number; r: number; fill: string }) => (
  <g>
    <circle cx={cx} cy={cy} r={r} fill={fill} stroke={KP.ink} strokeWidth="3" />
    <circle cx={cx - r * 0.35} cy={cy - r * 0.1} r={r * 0.11} fill={KP.ink} />
    <circle cx={cx + r * 0.35} cy={cy - r * 0.1} r={r * 0.11} fill={KP.ink} />
    <path d={`M${cx - r * 0.4} ${cy + r * 0.3} Q${cx} ${cy + r * 0.7} ${cx + r * 0.4} ${cy + r * 0.3}`} stroke={KP.ink} strokeWidth="3" fill="none" strokeLinecap="round" />
  </g>
);

/** Two friends side by side with a flag between them. */
export function SiblingArt({ className = "w-full h-full" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false">
      <circle cx="50" cy="50" r="48" fill={KP["sun-light"]} stroke={KP["sun-deep"]} strokeWidth="4" />
      <Face cx={30} cy={58} r={19} fill={KP.coral} />
      <Face cx={70} cy={58} r={19} fill={KP["ocean-mid"] ?? KP.ocean} />
      <path d="M50 44 V10" stroke={KP.bark} strokeWidth="4" strokeLinecap="round" />
      <path d="M50 11 L68 17 L50 25Z" fill={KP.berry} />
    </svg>
  );
}

/** Race: two flags, one for each child. */
export function RaceArt({ className = "w-full h-full" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false">
      <path d="M28 90 V14" stroke={KP.bark} strokeWidth="6" strokeLinecap="round" />
      <path d="M31 16 Q48 8 60 17 Q68 21 76 17 V42 Q66 47 58 42 Q46 35 31 43Z" fill={KP.coral} />
      <path d="M72 92 V40" stroke={KP.bark} strokeWidth="6" strokeLinecap="round" />
      <path d="M69 42 Q54 35 44 43 Q37 47 30 43 V66 Q39 71 46 66 Q57 60 69 68Z" fill={KP.ocean} />
      <path d="M50 20 L53 27 L60 27.5 L54.5 32 L56.5 39 L50 35 L43.5 39 L45.5 32 L40 27.5 L47 27Z" fill={KP.sun} />
    </svg>
  );
}

/** Team: two friends holding up one big star together. */
export function TeamArt({ className = "w-full h-full" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false">
      <path d="M50 8 L59 30 L83 32 L65 48 L71 72 L50 59 L29 72 L35 48 L17 32 L41 30Z" fill={KP.sun} stroke={KP["sun-deep"]} strokeWidth="4" strokeLinejoin="round" />
      <Face cx={24} cy={80} r={15} fill={KP.coral} />
      <Face cx={76} cy={80} r={15} fill={KP["ocean-mid"] ?? KP.ocean} />
    </svg>
  );
}

export function CheerArt({ id, className = "w-full h-full" }: { id: CheerId; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false">
      {id === "star" && (
        <path d="M50 8 L62 36 L92 39 L69 58 L76 88 L50 72 L24 88 L31 58 L8 39 L38 36Z" fill={KP.sun} stroke={KP["sun-deep"]} strokeWidth="5" strokeLinejoin="round" />
      )}
      {id === "heart" && (
        <path d="M50 86 C20 66 8 50 8 34 C8 20 20 12 31 12 C40 12 47 18 50 25 C53 18 60 12 69 12 C80 12 92 20 92 34 C92 50 80 66 50 86Z" fill={KP.berry} stroke={KP.ink} strokeWidth="4" strokeLinejoin="round" />
      )}
      {id === "high-five" && (
        <g fill={KP["sun-light"]} stroke={KP["sun-deep"]} strokeWidth="4" strokeLinejoin="round">
          <path d="M30 88 V52 Q30 46 35 46 Q40 46 40 52 V34 Q40 28 45 28 Q50 28 50 34 V30 Q50 24 55 24 Q60 24 60 30 V36 Q60 30 65 30 Q70 30 70 36 V60 Q74 54 79 57 Q83 60 80 66 L70 88Z" />
          <path d="M14 30 L22 38 M50 12 V20 M84 28 L77 36" stroke={KP.coral} strokeWidth="5" strokeLinecap="round" />
        </g>
      )}
      {id === "thumbs-up" && (
        <g fill={KP["sun-light"]} stroke={KP["sun-deep"]} strokeWidth="4" strokeLinejoin="round">
          <path d="M22 50 H34 V88 H22 Q16 88 16 82 V56 Q16 50 22 50Z" />
          <path d="M36 50 L48 24 Q50 14 58 16 Q64 18 62 28 L58 44 H80 Q88 44 86 54 L80 82 Q78 88 70 88 H36Z" />
        </g>
      )}
    </svg>
  );
}
