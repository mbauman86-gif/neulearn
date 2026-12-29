/**
 * The places on Ari's Island. Every place is drawn in the same 400 by 270 box so the
 * scene can put it anywhere: landmark at the back, trees behind the signs, flowers in
 * front, name plank at the foot. Signs and gates are real buttons and live in
 * IslandScene, on top of this.
 *
 * Growth is real data: one flower per finished lesson, one tree per practiced skill.
 */
import type { ReactNode } from "react";
import { KP } from "@/lib/kpColors";
import { MAX_FLOWERS, type PlaceSubject, type TreeStage } from "@shared/places";
import { Heart } from "../art/Pictures";

export const PLACE_W = 400;
export const PLACE_H = 270;

/** Where the row of signs stands, as a fraction of the place box. */
export const SIGN_Y = 122;

// ---------- ground and landmark ----------

const Ground = ({ base, light }: { base: string; light: string }) => (
  <g>
    <path d="M10 176 Q6 92 96 84 Q200 66 306 84 Q396 92 391 176 Q394 256 288 262 Q200 270 112 262 Q8 256 10 176Z" fill={base} />
    <path d="M30 178 Q28 112 112 104 Q200 90 290 104 Q374 112 370 178 Q372 236 282 242 Q200 248 118 242 Q30 236 30 178Z" fill={light} />
  </g>
);

const steppingStone = (x: number, y: number, n: number) => (
  <g key={n}>
    <ellipse cx={x} cy={y + 4} rx="17" ry="12" fill={KP["mane-deep"]} opacity="0.5" />
    <ellipse cx={x} cy={y} rx="17" ry="12" fill={KP.cream} />
    <text x={x} y={y + 6.5} textAnchor="middle" fontSize="19" fontWeight="700" fill={KP.ink} fontFamily="Atkinson Hyperlegible, Nunito, sans-serif">
      {n}
    </text>
  </g>
);

const LANDMARKS: Record<PlaceSubject, ReactNode> = {
  MATH: (
    <g>
      <path d="M16 160 Q26 40 104 60 Q156 78 178 150Z" fill={KP["sun-deep"]} />
      <path d="M222 150 Q250 34 318 54 Q378 70 384 160Z" fill={KP["sun-deep"]} />
      <path d="M78 134 Q130 -4 214 6 Q286 16 330 134Z" fill={KP.sun} />
      <path d="M132 134 Q160 24 208 22 Q184 60 188 134Z" fill={KP["sun-light"]} opacity="0.65" />
      {/* The way up the hill, counted as you go. */}
      {steppingStone(152, 56, 1)}
      {steppingStone(184, 34, 2)}
      {steppingStone(222, 26, 3)}
      <Ground base={KP["sun-deep"]} light={KP["sun-light"]} />
    </g>
  ),
  READING: (
    <g>
      {[[34, 78, 44], [96, 52, 48], [304, 52, 48], [366, 78, 44]].map(([x, y, r]) => (
        <circle key={x} cx={x} cy={y} r={r} fill={KP["leaf-deep"]} opacity="0.85" />
      ))}
      {[[64, 82, 42], [336, 82, 42], [140, 64, 36], [260, 64, 36]].map(([x, y, r]) => (
        <circle key={x} cx={x} cy={y} r={r} fill={KP["leaf-mid"]} />
      ))}
      <Ground base={KP["leaf-mid"]} light={KP["leaf-light"]} />
      {/* The treehouse is an open book. */}
      <rect x="186" y="60" width="28" height="78" rx="9" fill={KP.bark} />
      <path d="M200 26 Q160 2 116 14 V78 Q160 66 200 88 Q240 66 284 78 V14 Q240 2 200 26Z" fill={KP["ocean-mid"]} />
      <path d="M200 32 Q164 12 124 21 V70 Q162 60 200 78Z" fill={KP.cream} />
      <path d="M200 32 Q236 12 276 21 V70 Q238 60 200 78Z" fill={KP.white} />
    </g>
  ),
  CHARACTER: (
    <g>
      <path d="M26 124 Q30 58 104 48 Q200 28 296 48 Q370 58 374 124Z" fill={KP["leaf-mid"]} />
      {[42, 78, 116, 284, 322, 358].map((x, i) => (
        <circle key={x} cx={x} cy={[84, 62, 50, 50, 62, 84][i]} r="25" fill={i % 2 ? KP["leaf-mid"] : KP.leaf} />
      ))}
      <Ground base={KP["coral-light"]} light={KP["leaf-light"]} />
      {/* The heart gate. */}
      <path d="M112 142 V88 Q112 20 200 20 Q288 20 288 88 V142" stroke={KP.white} strokeWidth="16" fill="none" strokeLinecap="round" />
      <path d="M112 142 V88 Q112 20 200 20 Q288 20 288 88 V142" stroke={KP["coral-light"]} strokeWidth="6" fill="none" strokeLinecap="round" />
      <g transform="translate(172 -8) scale(0.56)"><Heart /></g>
    </g>
  ),
  SCIENCE: (
    <g>
      <path d="M12 120 Q30 52 104 58 Q200 34 298 58 Q372 52 388 120Z" fill={KP["grass-deep"]} />
      <Ground base={KP.sand} light={KP.ocean} />
      <path d="M44 176 Q44 122 120 114 Q200 102 282 114 Q356 122 356 170 Q300 134 200 134 Q100 134 44 176Z" fill={KP["ocean-light"]} />
      <g stroke={KP.white} strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.7">
        <path d="M60 196 Q72 190 84 196" />
        <path d="M306 214 Q318 208 330 214" />
      </g>
      {[[70, 172, 1], [334, 180, -1]].map(([x, y, s]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s} 1)`}>
          <path d="M0 0 L25 -5 A26 12 0 1 1 18 -10Z" fill={KP["leaf-mid"]} />
        </g>
      ))}
      {[[24, 126], [36, 118], [366, 118], [380, 128]].map(([x, y]) => (
        <g key={x}>
          <path d={`M${x} ${y + 30} V${y - 34}`} stroke={KP["leaf-deep"]} strokeWidth="5" strokeLinecap="round" />
          <rect x={x - 6} y={y - 52} width="12" height="28" rx="6" fill={KP.bark} />
        </g>
      ))}
    </g>
  ),
};

// ---------- flowers: one per finished lesson ----------

function Flower({ subject, index }: { subject: PlaceSubject; index: number }) {
  const stem = <path d="M0 0 V-17" stroke={KP["leaf-deep"]} strokeWidth="3.6" strokeLinecap="round" />;
  switch (subject) {
    case "MATH": // sunflowers
      return (
        <g>
          {stem}
          {Array.from({ length: 8 }, (_, i) => (
            <ellipse key={i} cx="0" cy="-33" rx="4.2" ry="6.6" fill={KP["sun-deep"]} transform={`rotate(${i * 45} 0 -24)`} />
          ))}
          <circle cx="0" cy="-24" r="6.4" fill={KP["bark-deep"]} />
        </g>
      );
    case "READING": // letter leaves
      return (
        <g>
          {stem}
          <path d="M0 -8 Q-16 -18 -11 -34 Q0 -44 11 -34 Q16 -18 0 -8Z" fill={[KP.sun, KP["coral-light"], KP.cream][index % 3]} />
          <text x="0" y="-19" textAnchor="middle" fontSize="15" fontWeight="700" fill={KP.ink} fontFamily="Atkinson Hyperlegible, Nunito, sans-serif">
            {String.fromCharCode(97 + (index % 26))}
          </text>
        </g>
      );
    case "CHARACTER": // heart flowers
      return (
        <g>
          {stem}
          <g transform="translate(-13 -40) scale(0.26)"><Heart color={[KP.coral, KP.pink, KP.berry][index % 3]} /></g>
        </g>
      );
    case "SCIENCE": // lilies
      return (
        <g>
          <ellipse cx="0" cy="-3" rx="15" ry="5.5" fill={KP["leaf-mid"]} />
          {[-44, 44, -20, 20, 0].map((a) => (
            <ellipse key={a} cx="0" cy="-15" rx="5" ry="11" fill={a === 0 ? KP.white : KP.pink} transform={`rotate(${a} 0 -5)`} />
          ))}
        </g>
      );
  }
}

/** Something standing in the place, so flowers grow beside it and never under it. */
export interface Standing {
  readonly x: number;
  readonly radius: number;
}

// The front row fills first, from the middle out. The rows behind it grow in the gaps
// between the signs.
const BED_X = Array.from({ length: 12 }, (_, i) => 64 + i * 24.7).sort((a, b) => Math.abs(a - 200) - Math.abs(b - 200));

function flowerSpots(standing: ReadonlyArray<Standing>): Array<[number, number]> {
  const free = BED_X.filter((x) => standing.every((s) => Math.abs(s.x - x) > s.radius));
  const spots: Array<[number, number]> = [
    ...BED_X.map((x): [number, number] => [x, 250]),
    ...free.map((x): [number, number] => [x + 6, 224]),
    ...free.map((x): [number, number] => [x - 4, 199]),
    // A busy place still has room for every flower along its sides.
    [40, 232], [362, 232], [34, 206], [368, 206], [44, 180], [358, 180], [60, 156], [342, 156],
  ];
  return spots.slice(0, MAX_FLOWERS);
}

/** Small things that belong to a place and are there from the first day. */
const DETAILS: Record<PlaceSubject, ReactNode> = {
  MATH: (
    <g>
      <g transform="translate(40 214)">
        <ellipse cx="0" cy="0" rx="17" ry="8" fill={KP["stone-deep"]} />
        <ellipse cx="1" cy="-12" rx="12.5" ry="7" fill={KP.stone} />
        <ellipse cx="-1" cy="-23" rx="8.5" ry="6" fill={KP["stone-deep"]} />
      </g>
      <g transform="translate(362 214)">
        <ellipse cx="0" cy="0" rx="17" ry="8" fill={KP["stone-deep"]} />
        <ellipse cx="0" cy="-12" rx="11" ry="7" fill={KP.stone} />
      </g>
    </g>
  ),
  READING: (
    <g>
      <g transform="translate(38 212)">
        <rect x="-18" y="-6" width="36" height="10" rx="4" fill={KP["ocean-mid"]} />
        <rect x="-14" y="-16" width="32" height="10" rx="4" fill={KP.coral} />
        <rect x="-17" y="-26" width="29" height="10" rx="4" fill={KP.sun} />
      </g>
      <g transform="translate(362 214)">
        <path d="M-5 0 L-4 -14 H4 L5 0Z" fill={KP.cream} />
        <path d="M-16 -12 Q-14 -30 0 -30 Q14 -30 16 -12Z" fill={KP.coral} />
        <circle cx="-6" cy="-20" r="3" fill={KP.cream} />
        <circle cx="6" cy="-22" r="2.6" fill={KP.cream} />
      </g>
    </g>
  ),
  CHARACTER: (
    <g>
      <g transform="translate(40 214)">
        <path d="M-13 -20 H9 L12 2 H-15Z" fill={KP.ocean} />
        <path d="M10 -6 L24 -22" stroke={KP["ocean-mid"]} strokeWidth="6" strokeLinecap="round" />
        <path d="M-12 -16 Q-28 -10 -14 -2" stroke={KP["ocean-mid"]} strokeWidth="5" fill="none" />
      </g>
      <g transform="translate(360 212)">
        <path d="M-14 -14 H14 L10 4 H-10Z" fill={KP["bark-light"]} />
        <circle cx="-6" cy="-19" r="7" fill={KP.leaf} />
        <circle cx="6" cy="-19" r="7" fill={KP["leaf-mid"]} />
        <circle cx="0" cy="-25" r="6" fill={KP.pink} />
      </g>
    </g>
  ),
  SCIENCE: (
    <g transform="translate(334 178)">
      <ellipse cx="0" cy="-8" rx="13" ry="10" fill={KP["leaf-light"]} />
      <circle cx="-7" cy="-17" r="5.5" fill={KP["leaf-light"]} />
      <circle cx="7" cy="-17" r="5.5" fill={KP["leaf-light"]} />
      <circle cx="-7" cy="-17.5" r="2.7" fill={KP.ink} />
      <circle cx="7" cy="-17.5" r="2.7" fill={KP.ink} />
      <path d="M-6 -7 Q0 -2 6 -7" stroke={KP.ink} strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </g>
  ),
};

// ---------- trees: one per practiced skill ----------

const CROWNS: Record<PlaceSubject, { dark: string; light: string; fruit: string }> = {
  MATH: { dark: KP["leaf-mid"], light: KP.leaf, fruit: KP.coral },
  READING: { dark: KP["leaf-deep"], light: KP["leaf-mid"], fruit: KP.sun },
  CHARACTER: { dark: KP["leaf-mid"], light: KP["grass-deep"], fruit: KP.berry },
  SCIENCE: { dark: KP["leaf-deep"], light: KP.leaf, fruit: KP["ocean-light"] },
};

export function Tree({ subject, stage }: { subject: PlaceSubject; stage: TreeStage }) {
  const { dark, light, fruit } = CROWNS[subject];
  if (stage === "sprout") {
    return (
      <g>
        <ellipse cx="0" cy="0" rx="14" ry="5" fill={KP.bark} />
        <path d="M0 -1 V-20" stroke={KP["leaf-deep"]} strokeWidth="4.5" strokeLinecap="round" />
        <path d="M0 -14 Q-18 -16 -19 -32 Q-2 -32 0 -14Z" fill={KP.leaf} />
        <path d="M0 -18 Q4 -36 21 -36 Q20 -18 0 -18Z" fill={KP["leaf-light"]} />
      </g>
    );
  }
  // Young trees are the same shape, smaller.
  const scale = stage === "young" ? 0.66 : 1;
  return (
    <g transform={`scale(${scale})`}>
      <ellipse cx="0" cy="0" rx="22" ry="6" fill={KP.ink} opacity="0.14" />
      <path d="M-7 0 L-5 -48 H5 L7 0Z" fill={KP.bark} />
      {subject === "READING" ? (
        <g>
          <path d="M0 -112 L30 -62 H-30Z" fill={light} strokeLinejoin="round" stroke={light} strokeWidth="8" />
          <path d="M0 -88 L36 -30 H-36Z" fill={dark} strokeLinejoin="round" stroke={dark} strokeWidth="8" />
        </g>
      ) : (
        <g>
          <circle cx="-19" cy="-54" r="20" fill={dark} />
          <circle cx="19" cy="-54" r="20" fill={dark} />
          <circle cx="0" cy="-72" r="25" fill={light} />
        </g>
      )}
      {stage === "fruit" &&
        [[-20, -52], [18, -46], [-2, -78], [12, -68], [-8, -44]].map(([x, y]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r="6" fill={fruit} />
        ))}
    </g>
  );
}

// The sides fill first so the signs do not hide them.
const TREE_SPOTS: Array<[number, number]> = [
  [30, 146], [370, 146], [66, 118], [334, 118], [108, 102], [292, 102], [6, 116], [394, 116],
];

// ---------- the place ----------

export interface PlaceGrowth {
  readonly flowerSizes: ReadonlyArray<number>;
  readonly trees: ReadonlyArray<{ skillId: string; stage: TreeStage }>;
}

export function PlaceArt({
  subject,
  growth,
  standing = [],
  newFlower = false,
  grownSkillIds,
}: {
  subject: PlaceSubject;
  growth: PlaceGrowth;
  /** Signs, a gate or Ari, in this place's own coordinates. */
  standing?: ReadonlyArray<Standing>;
  /** The child just came home: the newest flower pops up. */
  newFlower?: boolean;
  /** Trees that are taller than last time stretch once. */
  grownSkillIds?: ReadonlySet<string>;
}) {
  const { flowerSizes, trees } = growth;
  const spots = flowerSpots(standing);
  const sizes = flowerSizes.slice(0, spots.length);
  // Past 20 lessons a finish makes a flower bigger instead of adding one.
  const newest = flowerSizes.every((size) => size === 1) ? sizes.length - 1 : Math.max(0, sizes.lastIndexOf(Math.max(...sizes)));
  const planted = sizes
    .map((size, i) => ({ size, i, x: spots[i][0], y: spots[i][1] }))
    .sort((a, b) => a.y - b.y);

  return (
    <g data-testid={`v2-place-art-${subject.toLowerCase()}`}>
      {LANDMARKS[subject]}
      {DETAILS[subject]}
      <g data-testid={`v2-trees-${subject.toLowerCase()}`} data-count={trees.length}>
        {trees
          .slice(0, TREE_SPOTS.length)
          .map((tree, i) => ({ tree, x: TREE_SPOTS[i][0], y: TREE_SPOTS[i][1] }))
          .sort((a, b) => a.y - b.y)
          .map(({ tree, x, y }) => (
            <g key={tree.skillId} transform={`translate(${x} ${y})`}>
              <g className={grownSkillIds?.has(tree.skillId) ? "kp-from-foot animate-kp-grow" : undefined}>
                <Tree subject={subject} stage={tree.stage} />
              </g>
            </g>
          ))}
      </g>
      {/* A new place is not empty: soil waits for the first flowers. */}
      {sizes.length === 0 && subject !== "SCIENCE" &&
        [[126, 238], [274, 238]].map(([x, y]) => (
          <g key={x}>
            <ellipse cx={x} cy={y} rx="46" ry="11" fill={KP.bark} opacity="0.7" />
            {[-24, 0, 24].map((dx) => (
              <path
                key={dx}
                d={`M${x + dx} ${y} q-7 -2 -8 -10 q8 0 8 10 q0 -8 8 -11 q1 9 -8 11Z`}
                fill={KP["leaf-light"]}
                stroke={KP["leaf-mid"]}
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            ))}
          </g>
        ))}
      <g data-testid={`v2-flowers-${subject.toLowerCase()}`} data-count={sizes.length}>
        {planted.map(({ size, i, x, y }) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${1 + Math.min(size - 1, 4) * 0.12})`}>
            <g className={newFlower && i === newest ? "kp-from-foot animate-kp-pop" : undefined}>
              <Flower subject={subject} index={i} />
            </g>
          </g>
        ))}
      </g>
    </g>
  );
}

/** Quiet Hill, 180 by 130. Nothing grows here, because faith is not scored. */
export function QuietHillArt() {
  return (
    <g>
      <path d="M2 108 Q34 34 90 32 Q146 34 178 108 Q150 128 90 128 Q30 128 2 108Z" fill={KP["grass-deep"]} />
      <path d="M22 106 Q50 46 88 44 Q68 74 72 122 Q40 120 22 106Z" fill={KP["leaf-light"]} />
      <circle cx="90" cy="36" r="36" fill={KP["sun-light"]} opacity="0.6" className="kp-from-middle animate-kp-glow" />
      <g transform="translate(60 0) scale(0.6)">
        <path d="M34 22 Q50 2 66 22" stroke={KP["bark-deep"]} strokeWidth="6" fill="none" />
        <rect x="28" y="20" width="44" height="10" rx="5" fill={KP["bark-deep"]} />
        <rect x="32" y="30" width="36" height="46" rx="8" className="fill-nl-faith" />
        <path d="M50 40 Q62 56 50 68 Q38 56 50 40Z" fill={KP.cream} />
        <rect x="26" y="74" width="48" height="12" rx="6" fill={KP["bark-deep"]} />
      </g>
    </g>
  );
}
