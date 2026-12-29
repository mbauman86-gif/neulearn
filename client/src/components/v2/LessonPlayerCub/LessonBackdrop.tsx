/** The lesson happens inside the place: its own sky, hills and color. */
import { KP } from "@/lib/kpColors";
import type { PlaceSubject } from "@shared/places";
import { Cloud } from "../World/Seascape";
import { Tree } from "../World/placeArt";

const LOOK: Record<PlaceSubject, { sky: string; far: string; near: string; ground: string }> = {
  MATH: { sky: KP.cream, far: KP.sun, near: KP["sun-deep"], ground: KP.sun },
  READING: { sky: KP.cream, far: KP["leaf-mid"], near: KP["leaf-deep"], ground: KP.leaf },
  CHARACTER: { sky: KP.cream, far: KP.pink, near: KP.coral, ground: KP["leaf-light"] },
  SCIENCE: { sky: KP.cream, far: KP.ocean, near: KP["ocean-mid"], ground: KP.sand },
};

export function LessonBackdrop({ subject }: { subject: PlaceSubject }) {
  const { sky, far, near, ground } = LOOK[subject];
  return (
    <svg className="fixed inset-0 h-full w-full" viewBox="0 0 1024 768" preserveAspectRatio="xMidYMax slice" aria-hidden focusable="false">
      <defs>
        <linearGradient id="kp-lesson-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={KP.sky} />
          <stop offset="0.8" stopColor={sky} />
        </linearGradient>
      </defs>
      <rect x="-2000" y="-2000" width="5000" height="2001" fill={KP.sky} />
      <rect x="-2000" width="5000" height="768" fill="url(#kp-lesson-sky)" />
      <Cloud x={560} y={150} s={0.9} />
      <Cloud x={90} y={210} s={0.8} />
      <Cloud x={960} y={230} s={0.8} />
      <g fill={far} opacity="0.5">
        <ellipse cx="120" cy="770" rx="330" ry="250" />
        <ellipse cx="900" cy="780" rx="370" ry="270" />
      </g>
      <g fill={near} opacity="0.55">
        <ellipse cx="-60" cy="790" rx="340" ry="190" />
        <ellipse cx="520" cy="830" rx="430" ry="230" />
        <ellipse cx="1120" cy="800" rx="330" ry="200" />
      </g>
      {[[40, 690, 1.25], [980, 694, 1.35], [118, 700, 0.85], [905, 704, 0.8]].map(([x, y, s]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}><Tree subject={subject} stage="tall" /></g>
      ))}
      <path d="M-200 712 Q300 676 520 700 Q780 678 1240 712 V800 H-200Z" fill={ground} />
    </svg>
  );
}
