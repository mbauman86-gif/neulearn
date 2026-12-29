/** The 18 island treasures (shared/treasures.ts), each in a 100 by 100 box with its foot
 * near the bottom so it can stand on the island. Decorative: the name is always spoken. */
import type { ReactNode } from "react";
import { KP } from "@/lib/kpColors";
import { Picture } from "./Pictures";

const eye = (x: number, y: number, r = 3.4) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={KP.ink} />
    <circle cx={x + 1.1} cy={y - 1.2} r={r / 3} fill={KP.white} />
  </g>
);

const ART: Record<string, ReactNode> = {
  kite: (
    <g>
      <path d="M50 66 Q36 78 52 84 Q66 90 54 98" stroke={KP.berry} strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M50 4 L80 36 L50 70 L20 36Z" fill={KP.coral} />
      <path d="M50 4 L80 36 H50Z" fill={KP.sun} />
      <path d="M50 36 V70 L20 36Z" fill={KP.ocean} />
      <path d="M40 82 L52 84 L44 92Z M66 86 L56 90 L66 96Z" fill={KP.sun} />
    </g>
  ),
  swing: (
    <g>
      <path d="M16 94 L28 14 M84 94 L72 14" stroke={KP.bark} strokeWidth="8" strokeLinecap="round" />
      <path d="M22 14 H78" stroke={KP["bark-deep"]} strokeWidth="9" strokeLinecap="round" />
      <g className="animate-kp-sway" style={{ transformOrigin: "50px 14px" }}>
        <path d="M40 16 V66 M60 16 V66" stroke={KP.sand} strokeWidth="4" />
        <rect x="32" y="64" width="36" height="9" rx="4.5" fill={KP.coral} />
      </g>
    </g>
  ),
  bridge: (
    <g>
      <path d="M4 82 Q50 34 96 82 L96 94 Q50 52 4 94Z" fill={KP["bark-light"]} />
      <path d="M4 66 Q50 18 96 66" stroke={KP.bark} strokeWidth="7" fill="none" strokeLinecap="round" />
      {[[14, 58, 80], [32, 44, 66], [50, 40, 62], [68, 44, 66], [86, 58, 80]].map(([x, a, b]) => (
        <path key={x} d={`M${x} ${a} V${b}`} stroke={KP.bark} strokeWidth="6" strokeLinecap="round" />
      ))}
    </g>
  ),
  fountain: (
    <g>
      <path d="M50 22 Q28 16 24 48 M50 22 Q72 16 76 48 M50 20 V50" stroke={KP["ocean-light"]} strokeWidth="7" strokeLinecap="round" fill="none" />
      <path d="M44 48 H56 L60 76 H40Z" fill={KP["stone-deep"]} />
      <ellipse cx="50" cy="50" rx="22" ry="7" fill={KP.stone} />
      <path d="M8 72 H92 L82 94 H18Z" fill={KP.stone} />
      <ellipse cx="50" cy="72" rx="42" ry="10" fill={KP.ocean} />
      <ellipse cx="38" cy="70" rx="12" ry="3" fill={KP["ocean-light"]} />
    </g>
  ),
  rainbow: (
    <g fill="none" strokeWidth="9">
      <path d="M10 80 A40 46 0 0 1 90 80" stroke={KP.coral} />
      <path d="M19 80 A31 37 0 0 1 81 80" stroke={KP.sun} />
      <path d="M28 80 A22 28 0 0 1 72 80" stroke={KP.leaf} />
      <path d="M37 80 A13 19 0 0 1 63 80" stroke={KP.ocean} />
      {[16, 84].map((x) => (
        <g key={x} fill={KP.white} stroke="none">
          <circle cx={x - 8} cy="84" r="9" />
          <circle cx={x + 8} cy="84" r="9" />
          <circle cx={x} cy="78" r="11" />
        </g>
      ))}
    </g>
  ),
  windmill: (
    <g>
      <path d="M36 40 H64 L74 96 H26Z" fill={KP.cream} />
      <path d="M64 40 L74 96 H56 L54 40Z" fill={KP.sand} />
      <path d="M32 42 Q50 14 68 42Z" fill={KP.coral} />
      <path d="M43 96 V80 Q50 70 57 80 V96Z" fill={KP.bark} />
      <g className="kp-from-middle animate-kp-sway">
        {[45, 135, 225, 315].map((a) => (
          <path key={a} d="M50 42 L45 8 H57 L54 42Z" fill={KP.ocean} transform={`rotate(${a} 50 42)`} />
        ))}
      </g>
      <circle cx="50" cy="42" r="6" fill={KP["bark-deep"]} />
    </g>
  ),
  lantern: (
    <g>
      <path d="M50 96 V10 Q50 4 62 4 H72" stroke={KP["bark-deep"]} strokeWidth="7" strokeLinecap="round" fill="none" />
      <circle cx="72" cy="34" r="22" fill={KP["sun-light"]} opacity="0.55" className="kp-from-middle animate-kp-glow" />
      <path d="M72 6 V16" stroke={KP["bark-deep"]} strokeWidth="4" />
      <rect x="59" y="16" width="26" height="34" rx="8" fill={KP.sun} />
      <rect x="57" y="13" width="30" height="7" rx="3.5" fill={KP.coral} />
      <rect x="57" y="47" width="30" height="7" rx="3.5" fill={KP.coral} />
      <ellipse cx="50" cy="96" rx="16" ry="4" fill={KP["bark-deep"]} />
    </g>
  ),
  boat: (
    <g>
      <path d="M52 8 V64" stroke={KP["bark-deep"]} strokeWidth="6" strokeLinecap="round" />
      <path d="M57 12 Q92 34 84 58 H57Z" fill={KP.cream} />
      <path d="M47 20 Q22 40 22 58 H47Z" fill={KP.coral} />
      <path d="M8 66 H92 Q86 92 66 92 H34 Q14 92 8 66Z" fill={KP.bark} />
      <path d="M8 66 H92 L89 74 H11Z" fill={KP["bark-light"]} />
    </g>
  ),
  birdhouse: (
    <g>
      <path d="M50 70 V96" stroke={KP["bark-deep"]} strokeWidth="9" strokeLinecap="round" />
      <path d="M24 38 H76 V74 H24Z" fill={KP.ocean} />
      <path d="M12 42 L50 8 L88 42 L80 48 L50 22 L20 48Z" fill={KP.coral} strokeLinejoin="round" stroke={KP.coral} strokeWidth="4" />
      <circle cx="50" cy="52" r="11" fill={KP["bark-deep"]} />
      <path d="M50 69 H64" stroke={KP["bark-deep"]} strokeWidth="5" strokeLinecap="round" />
    </g>
  ),
  treehouse: (
    <g>
      <rect x="42" y="50" width="16" height="46" rx="5" fill={KP.bark} />
      <circle cx="24" cy="36" r="20" fill={KP["leaf-mid"]} />
      <circle cx="76" cy="36" r="20" fill={KP["leaf-mid"]} />
      <circle cx="50" cy="22" r="22" fill={KP.leaf} />
      <rect x="26" y="40" width="48" height="28" rx="4" fill={KP["bark-light"]} />
      <path d="M20 42 L50 22 L80 42Z" fill={KP.coral} strokeLinejoin="round" stroke={KP.coral} strokeWidth="4" />
      <rect x="43" y="48" width="14" height="20" rx="6" fill={KP["bark-deep"]} />
      <path d="M66 68 V96 M76 68 V96 M66 76 H76 M66 86 H76" stroke={KP["bark-deep"]} strokeWidth="3.5" />
    </g>
  ),
  bunny: (
    <g>
      <ellipse cx="54" cy="74" rx="27" ry="21" fill={KP.white} />
      <circle cx="80" cy="74" r="9" fill={KP.cream} />
      <ellipse cx="32" cy="20" rx="7.5" ry="18" fill={KP.white} />
      <ellipse cx="48" cy="20" rx="7.5" ry="18" fill={KP.white} />
      <ellipse cx="32" cy="20" rx="3.6" ry="12" fill={KP.pink} />
      <ellipse cx="48" cy="20" rx="3.6" ry="12" fill={KP.pink} />
      <circle cx="40" cy="48" r="21" fill={KP.white} />
      {eye(33, 46)}
      {eye(47, 46)}
      <ellipse cx="40" cy="53" rx="3.4" ry="2.4" fill={KP.coral} />
      <circle cx="27" cy="54" r="4" fill={KP.blush} opacity="0.7" />
      <circle cx="53" cy="54" r="4" fill={KP.blush} opacity="0.7" />
      <ellipse cx="42" cy="92" rx="11" ry="5.5" fill={KP.cream} />
      <ellipse cx="66" cy="92" rx="13" ry="5.5" fill={KP.cream} />
    </g>
  ),
  turtle: (
    <g>
      <ellipse cx="28" cy="84" rx="10" ry="8" fill={KP["leaf-light"]} />
      <ellipse cx="66" cy="84" rx="10" ry="8" fill={KP["leaf-light"]} />
      <circle cx="82" cy="56" r="15" fill={KP["leaf-light"]} />
      <path d="M8 78 Q10 34 46 34 Q80 34 82 78Z" fill={KP["leaf-mid"]} />
      <path d="M46 42 L58 52 L54 66 H38 L34 52Z" fill={KP.sun} />
      <circle cx="21" cy="62" r="6" fill={KP.sun} />
      <circle cx="70" cy="63" r="5" fill={KP.sun} />
      {eye(86, 53)}
      <path d="M82 62 Q88 66 93 61" stroke={KP.ink} strokeWidth="2.6" strokeLinecap="round" fill="none" />
    </g>
  ),
  owl: (
    <g>
      <path d="M20 26 L34 32 M80 26 L66 32" stroke={KP.bark} strokeWidth="12" strokeLinecap="round" />
      <ellipse cx="50" cy="58" rx="33" ry="36" fill={KP["bark-light"]} />
      <ellipse cx="50" cy="70" rx="20" ry="21" fill={KP["fur-light"]} />
      <ellipse cx="18" cy="62" rx="9" ry="20" fill={KP.bark} />
      <ellipse cx="82" cy="62" rx="9" ry="20" fill={KP.bark} />
      <circle cx="37" cy="44" r="14" fill={KP.white} />
      <circle cx="63" cy="44" r="14" fill={KP.white} />
      {eye(38, 45, 6)}
      {eye(62, 45, 6)}
      <path d="M44 54 H56 L50 64Z" fill={KP["sun-deep"]} />
      <path d="M38 94 V90 M62 94 V90" stroke={KP["sun-deep"]} strokeWidth="8" strokeLinecap="round" />
    </g>
  ),
  duck: <Picture name="duck" />,
  trophy: (
    <g>
      <path d="M24 22 Q4 22 10 40 Q14 54 32 52 M76 22 Q96 22 90 40 Q86 54 68 52" stroke={KP["sun-deep"]} strokeWidth="7" fill="none" />
      <path d="M22 12 H78 Q80 58 50 64 Q20 58 22 12Z" fill={KP.sun} />
      <path d="M44 60 H56 L58 78 H42Z" fill={KP["sun-deep"]} />
      <rect x="28" y="76" width="44" height="16" rx="6" fill={KP["bark"]} />
      <path d="M50 20 L55 32 L68 33 L58 41 L61 53 L50 46 L39 53 L42 41 L32 33 L45 32Z" fill={KP.cream} />
    </g>
  ),
  "star-crown": (
    <g>
      <path d="M12 82 L8 34 L30 54 L50 20 L70 54 L92 34 L88 82Z" fill={KP.sun} strokeLinejoin="round" stroke={KP.sun} strokeWidth="6" />
      <rect x="10" y="74" width="80" height="16" rx="8" fill={KP["sun-deep"]} />
      <circle cx="8" cy="30" r="7" fill={KP.berry} />
      <circle cx="92" cy="30" r="7" fill={KP.berry} />
      <circle cx="50" cy="15" r="9" fill={KP.coral} />
      <circle cx="50" cy="82" r="5.5" fill={KP.cream} />
      <circle cx="28" cy="82" r="4.5" fill={KP.ocean} />
      <circle cx="72" cy="82" r="4.5" fill={KP.ocean} />
    </g>
  ),
  pinwheel: (
    <g>
      <path d="M50 40 V96" stroke={KP.bark} strokeWidth="6" strokeLinecap="round" />
      <g className="kp-from-middle animate-kp-sway">
        {[KP.coral, KP.sun, KP.leaf, KP.ocean].map((color, i) => (
          <path key={color} d="M50 38 Q50 6 78 8 Q80 28 50 38Z" fill={color} transform={`rotate(${i * 90} 50 38)`} />
        ))}
      </g>
      <circle cx="50" cy="38" r="6" fill={KP.cream} />
    </g>
  ),
  ribbon: (
    <g>
      <path d="M34 54 L24 94 L42 84 L50 92 L50 58Z" fill={KP["ocean-mid"]} />
      <path d="M66 54 L76 94 L58 84 L50 92 L50 58Z" fill={KP.ocean} />
      {Array.from({ length: 10 }, (_, i) => (
        <circle key={i} cx="50" cy="13" r="10" fill={i % 2 ? KP.berry : KP["berry-light"]} transform={`rotate(${i * 36} 50 38)`} />
      ))}
      <circle cx="50" cy="38" r="22" fill={KP.cream} />
      <g transform="translate(35 23) scale(0.3)">
        <path d="M50 10 L61 37 L90 39 L68 58 L75 87 L50 71 L25 87 L32 58 L10 39 L39 37Z" fill={KP.sun} />
      </g>
    </g>
  ),
};

export function TreasureArt({
  id,
  sparkles = 0,
  className = "w-full h-full",
}: {
  id: string;
  sparkles?: number;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false">
      {ART[id] ?? ART["star-crown"]}
      {Array.from({ length: Math.min(sparkles, 2) }, (_, i) => (
        <path
          key={i}
          d="M0 -9 Q1.8 -1.8 9 0 Q1.8 1.8 0 9 Q-1.8 1.8 -9 0 Q-1.8 -1.8 0 -9Z"
          fill={KP.white}
          stroke={KP["sun-deep"]}
          strokeWidth="1.5"
          transform={`translate(${[91, 10][i]} ${[91, 11][i]})`}
        />
      ))}
    </svg>
  );
}

/** The chest itself, shut or open. */
export function ChestArt({ open = false, className = "w-full h-full" }: { open?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 120 110" className={className} aria-hidden focusable="false">
      <ellipse cx="60" cy="102" rx="50" ry="7" fill={KP.ink} opacity="0.15" />
      {open && (
        <g>
          <path d="M16 52 L8 4 H112 L104 52Z" fill={KP["sun-light"]} opacity="0.55" className="animate-kp-fade" />
          <path d="M14 46 L20 20 Q60 6 100 20 L106 46Z" fill={KP["bark-deep"]} />
          <path d="M22 42 L27 25 Q60 13 93 25 L98 42Z" fill={KP.bark} />
          <ellipse cx="60" cy="52" rx="44" ry="11" fill={KP.sun} />
          <circle cx="40" cy="48" r="8" fill={KP.coral} />
          <circle cx="62" cy="45" r="9" fill={KP["sun-light"]} />
          <circle cx="82" cy="49" r="7" fill={KP.berry} />
        </g>
      )}
      {!open && (
        <g>
          <path d="M12 56 Q12 18 60 18 Q108 18 108 56Z" fill={KP["bark-light"]} />
          <path d="M24 56 Q24 22 40 20 L48 19 V56Z M96 56 Q96 22 80 20 L72 19 V56Z" fill={KP.sun} opacity="0.95" />
        </g>
      )}
      <rect x="12" y="52" width="96" height="48" rx="8" fill={KP.bark} />
      <rect x="24" y="52" width="13" height="48" fill={KP.sun} />
      <rect x="83" y="52" width="13" height="48" fill={KP.sun} />
      <rect x="12" y="52" width="96" height="9" rx="4" fill={KP["bark-deep"]} />
      <rect x="48" y="48" width="24" height="26" rx="7" fill={KP["sun-deep"]} />
      <path d="M60 68 C52 62 53 55 57 56 Q60 56 60 59 Q60 56 63 56 C67 55 68 62 60 68Z" fill={KP.ink} />
    </svg>
  );
}

/** The challenge flag, planted on the beach. */
export function FlagArt({ className = "w-full h-full" }: { className?: string }) {
  return (
    <svg viewBox="0 0 110 120" className={className} aria-hidden focusable="false">
      <ellipse cx="34" cy="112" rx="26" ry="6" fill={KP["sand-deep"]} />
      <path d="M32 110 V12" stroke={KP.bark} strokeWidth="8" strokeLinecap="round" />
      <circle cx="32" cy="9" r="7" fill={KP.sun} />
      <g className="animate-kp-sway" style={{ transformOrigin: "34px 42px" }}>
        <path d="M36 16 Q60 6 78 18 Q90 24 104 18 V66 Q88 74 74 66 Q56 56 36 66Z" fill={KP.coral} />
        <path d="M70 24 L75 35 L87 36 L78 44 L81 56 L70 50 L59 56 L62 44 L53 36 L65 35Z" fill={KP.sun} />
      </g>
    </svg>
  );
}
