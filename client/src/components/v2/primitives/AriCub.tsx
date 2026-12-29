/**
 * Ari, the lion cub. One drawing with moods, so he looks like the same friend on every
 * screen. He never looks sad or disappointed.
 *
 * Shapes only, no outlines, to match the island. Moving parts use kp-* animations, which
 * stand still when the device asks for reduced motion.
 */
import type { CSSProperties, ReactNode } from "react";
import { KP } from "@/lib/kpColors";

export type AriMood = "idle" | "wave" | "talk" | "think" | "cheer" | "hug" | "nap";

export interface AriCubProps {
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly mood?: AriMood;
  /** Only his face, for small round buttons. */
  readonly headOnly?: boolean;
}

const MANE = Array.from({ length: 13 }, (_, i) => {
  const angle = (i / 13) * Math.PI * 2 - Math.PI / 2;
  return { x: 100 + Math.cos(angle) * 47, y: 84 + Math.sin(angle) * 45 };
});

function Eyes({ mood }: { mood: AriMood }) {
  if (mood === "cheer" || mood === "hug") {
    return (
      <g stroke={KP.ink} strokeWidth="4.5" strokeLinecap="round" fill="none">
        <path d="M76 86 Q84 75 92 86" />
        <path d="M108 86 Q116 75 124 86" />
      </g>
    );
  }
  if (mood === "nap") {
    return (
      <g stroke={KP.ink} strokeWidth="4" strokeLinecap="round" fill="none">
        <path d="M76 83 Q84 91 92 83" />
        <path d="M108 83 Q116 91 124 83" />
      </g>
    );
  }
  const look = mood === "think" ? { x: 2, y: -3 } : { x: 0, y: 0 };
  return (
    <g>
      {[84, 116].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="83" rx="7.5" ry="9.5" fill={KP.ink} />
          <circle cx={x + 2.4 + look.x} cy={79.5 + look.y} r="3" fill={KP.white} />
          <circle cx={x - 2.4 + look.x} cy={86.5 + look.y} r="1.5" fill={KP.white} />
        </g>
      ))}
    </g>
  );
}

function Mouth({ mood }: { mood: AriMood }) {
  if (mood === "talk" || mood === "cheer" || mood === "wave") {
    return (
      <g className={mood === "talk" ? "kp-from-middle animate-kp-talk" : undefined}>
        <path d="M89 105 Q100 109 111 105 Q110 121 100 121 Q90 121 89 105Z" fill={KP["bark-deep"]} />
        <path d="M94 116 Q100 111 106 116 Q104 121 100 121 Q96 121 94 116Z" fill={KP.coral} />
      </g>
    );
  }
  return (
    <path
      d={mood === "think" ? "M96 109 Q101 112 107 108" : "M89 106 Q95 113 100 106.5 Q105 113 111 106"}
      stroke={KP.ink}
      strokeWidth="3"
      strokeLinecap="round"
      fill="none"
    />
  );
}

function Head({ mood }: { mood: AriMood }) {
  return (
    <g>
      {MANE.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="19" fill={i % 2 ? KP.mane : KP["mane-deep"]} />
      ))}
      <ellipse cx="100" cy="84" rx="52" ry="50" fill={KP.mane} />
      {[63, 137].map((x) => (
        <g key={x}>
          <circle cx={x} cy="50" r="15" fill={KP.fur} />
          <circle cx={x} cy="51" r="8" fill={KP.blush} />
        </g>
      ))}
      <ellipse cx="100" cy="89" rx="43" ry="39" fill={KP.fur} />
      <path d="M90 50 Q95 36 100 47 Q106 34 111 50 Q100 56 90 50Z" fill={KP.mane} />
      <ellipse cx="69" cy="101" rx="8.5" ry="6" fill={KP.blush} opacity="0.75" />
      <ellipse cx="131" cy="101" rx="8.5" ry="6" fill={KP.blush} opacity="0.75" />
      <ellipse cx="91" cy="103" rx="12.5" ry="10.5" fill={KP["fur-light"]} />
      <ellipse cx="109" cy="103" rx="12.5" ry="10.5" fill={KP["fur-light"]} />
      <Mouth mood={mood} />
      <path d="M93 93 Q100 89.5 107 93 Q106 100 100 101 Q94 100 93 93Z" fill={KP.ink} />
      <Eyes mood={mood} />
    </g>
  );
}

function Arm({ d, paw }: { d: string; paw: [number, number] }) {
  return (
    <g>
      <path d={d} stroke={KP.fur} strokeWidth="19" strokeLinecap="round" fill="none" />
      <circle cx={paw[0]} cy={paw[1]} r="12" fill={KP["fur-light"]} />
    </g>
  );
}

function Arms({ mood }: { mood: AriMood }): ReactNode {
  switch (mood) {
    case "wave":
      return (
        <>
          <Arm d="M68 152 Q58 168 62 182" paw={[62, 184]} />
          <g className="kp-arm-wave animate-kp-wave" style={{ transformOrigin: "134px 154px" }}>
            <Arm d="M134 154 Q158 144 166 118" paw={[167, 114]} />
          </g>
        </>
      );
    case "cheer":
      return (
        <>
          <Arm d="M68 154 Q42 144 32 116" paw={[31, 112]} />
          <Arm d="M132 154 Q158 144 168 116" paw={[169, 112]} />
        </>
      );
    case "think":
      return (
        <>
          <Arm d="M68 152 Q58 168 62 182" paw={[62, 184]} />
          <Arm d="M134 158 Q142 142 126 130" paw={[123, 128]} />
        </>
      );
    case "hug":
      return (
        <>
          <path
            d="M100 190 C72 172 74 150 88 150 C95 150 100 157 100 161 C100 157 105 150 112 150 C126 150 128 172 100 190Z"
            fill={KP.coral}
          />
          <Arm d="M66 154 Q58 176 82 176" paw={[84, 176]} />
          <Arm d="M134 154 Q142 176 118 176" paw={[116, 176]} />
        </>
      );
    default:
      return (
        <>
          <Arm d="M68 152 Q58 168 62 182" paw={[62, 184]} />
          <Arm d="M132 152 Q142 168 138 182" paw={[138, 184]} />
        </>
      );
  }
}

function Napping() {
  return (
    <g>
      <ellipse cx="116" cy="204" rx="84" ry="10" fill={KP.ink} opacity="0.12" />
      <path d="M176 178 Q206 176 200 150" stroke={KP.fur} strokeWidth="11" strokeLinecap="round" fill="none" />
      <circle cx="200" cy="146" r="11" fill={KP.mane} />
      <g className="kp-from-foot animate-kp-breathe">
        <ellipse cx="128" cy="172" rx="62" ry="34" fill={KP.fur} />
        <ellipse cx="136" cy="184" rx="44" ry="19" fill={KP["fur-light"]} />
      </g>
      <ellipse cx="164" cy="198" rx="20" ry="11" fill={KP.fur} />
      <g transform="translate(-22 56) rotate(-5 100 90)">
        <Head mood="nap" />
      </g>
      <ellipse cx="52" cy="198" rx="19" ry="11" fill={KP["fur-light"]} />
      <ellipse cx="98" cy="200" rx="19" ry="11" fill={KP["fur-light"]} />
    </g>
  );
}

export function AriCub({ className = "w-40 h-40", style, mood = "idle", headOnly = false }: AriCubProps) {
  return (
    <svg
      viewBox={headOnly ? "32 16 136 136" : mood === "nap" ? "0 60 220 156" : "0 14 200 206"}
      role="img"
      aria-label="Ari the lion cub"
      className={className}
      style={style}
      data-testid="v2-ari-cub"
      data-mood={mood}
    >
      {headOnly ? (
        <Head mood={mood} />
      ) : mood === "nap" ? (
        <Napping />
      ) : (
        <g className={mood === "cheer" ? "kp-from-foot animate-kp-bounce" : undefined}>
          <ellipse cx="100" cy="209" rx="58" ry="8" fill={KP.ink} opacity="0.12" />
          <g className="kp-tail animate-kp-sway" style={{ transformOrigin: "136px 192px" }}>
            <path d="M134 192 Q172 196 170 162" stroke={KP.fur} strokeWidth="11" strokeLinecap="round" fill="none" />
            <circle cx="170" cy="156" r="12" fill={KP.mane} />
          </g>
          <path d="M60 178 Q60 130 100 130 Q140 130 140 178 Q140 206 100 206 Q60 206 60 178Z" fill={KP.fur} />
          <ellipse cx="100" cy="180" rx="26" ry="25" fill={KP["fur-light"]} />
          {[74, 126].map((x) => (
            <g key={x}>
              <ellipse cx={x} cy="201" rx="21" ry="12" fill={KP.fur} />
              <ellipse cx={x} cy="203" rx="13" ry="7" fill={KP["fur-light"]} />
            </g>
          ))}
          {mood !== "think" && <Arms mood={mood} />}
          <Head mood={mood} />
          {mood === "think" && <Arms mood={mood} />}
        </g>
      )}
    </svg>
  );
}
