/** Sky, sea, shore and paths: everything on the island that is not a place. Also the
 * backdrop for login, rest and the challenge, so the child is always in one world. */
import { KP } from "@/lib/kpColors";
import { PLACE_H, PLACE_W } from "./placeArt";
import { QUIET_HILL_H, QUIET_HILL_W, shore, type SceneLayout, type Spot } from "./layout";

const FAR = 3000;

export function Cloud({ x, y, s = 1, drift = false }: { x: number; y: number; s?: number; drift?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className={drift ? "animate-kp-drift" : undefined} fill={KP.white}>
        <ellipse cx="0" cy="10" rx="52" ry="15" />
        <circle cx="-22" cy="0" r="17" />
        <circle cx="4" cy="-9" r="23" />
        <circle cx="28" cy="1" r="15" />
      </g>
    </g>
  );
}

const Wave = ({ x, y }: Spot) => (
  <path
    d={`M${x} ${y} q9 -9 18 0 t18 0 t18 0`}
    stroke={KP.white}
    strokeWidth="4"
    strokeLinecap="round"
    fill="none"
    opacity="0.6"
  />
);

export function Palm({ x, y, flip = false, s = 1 }: Spot & { flip?: boolean; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <ellipse cx="0" cy="0" rx="20" ry="5" fill={KP.ink} opacity="0.13" />
      <path d="M-6 0 Q-2 -40 14 -66 L21 -62 Q8 -34 6 0Z" fill={KP["bark-light"]} />
      {[-150, -110, -60, -20, 25].map((a, i) => (
        <path
          key={a}
          d="M0 0 Q22 -20 48 -4 Q24 -4 0 0Z"
          fill={i % 2 ? KP.leaf : KP["leaf-mid"]}
          stroke={i % 2 ? KP.leaf : KP["leaf-mid"]}
          strokeWidth="5"
          strokeLinejoin="round"
          transform={`translate(18 -66) rotate(${a})`}
        />
      ))}
      <circle cx="14" cy="-60" r="5.5" fill={KP["bark-deep"]} />
      <circle cx="23" cy="-59" r="5.5" fill={KP["bark-deep"]} />
    </g>
  );
}

const Starfish = ({ x, y }: Spot) => (
  <path
    d="M0 -11 L3 -3.5 L11 -3 L5 2.5 L7 10.5 L0 6 L-7 10.5 L-5 2.5 L-11 -3 L-3 -3.5Z"
    fill={KP["coral-light"]}
    stroke={KP["coral-light"]}
    strokeWidth="4"
    strokeLinejoin="round"
    transform={`translate(${x} ${y}) rotate(14)`}
  />
);

/** Grass, daisies and small bushes between the places, so the island is not a flat green. */
function Meadow({ layout, taken }: { layout: SceneLayout; taken: ReadonlyArray<Spot> }) {
  const { island, places, placeScale, quietHill } = layout;
  const w = PLACE_W * placeScale;
  const h = PLACE_H * placeScale;
  const spots: Spot[] = [];
  for (let i = 0; i < 140 && spots.length < 34; i++) {
    // Evenly scattered and the same on every visit.
    const x = island.cx + (((i * 0.7549 + 0.3) % 1) * 2 - 1) * (island.rx - 70);
    const y = island.cy + (((i * 0.5698 + 0.1) % 1) * 2 - 1) * (island.ry - 62);
    const inPlace = places.some((p) => x > p.x - 14 && x < p.x + w + 14 && y > p.y - 10 && y < p.y + h + 24);
    const inTreasure = taken.some((t) => Math.abs(x - t.x) < 42 && y > t.y - 74 && y < t.y + 18);
    const onHill = x > quietHill.x - 12 && x < quietHill.x + QUIET_HILL_W + 12 && y > quietHill.y && y < quietHill.y + QUIET_HILL_H + 14;
    if (!inPlace && !inTreasure && !onHill) spots.push({ x, y });
  }
  return (
    <g>
      {spots.map(({ x, y }, i) =>
        i % 5 === 1 ? (
          <g key={i} transform={`translate(${x} ${y})`}>
            <ellipse cx="0" cy="1" rx="25" ry="5" fill={KP.ink} opacity="0.1" />
            <circle cx="-12" cy="-8" r="10" fill={KP["leaf-mid"]} />
            <circle cx="12" cy="-8" r="10" fill={KP["leaf-mid"]} />
            <circle cx="0" cy="-13" r="13" fill={KP.leaf} />
            {i % 2 === 0 && [[-6, -14], [6, -19], [11, -7]].map(([bx, by]) => <circle key={bx} cx={bx} cy={by} r="2.8" fill={KP.coral} />)}
          </g>
        ) : i % 3 === 0 ? (
          <g key={i} transform={`translate(${x} ${y})`}>
            {[0, 72, 144, 216, 288].map((a) => (
              <circle key={a} cx="0" cy="-4.4" r="3.4" fill={KP.white} transform={`rotate(${a})`} />
            ))}
            <circle r="2.8" fill={KP.sun} />
          </g>
        ) : (
          <path
            key={i}
            d="M-9 0 Q-9 -9 -13 -12 M0 0 V-16 M9 0 Q9 -9 13 -12"
            stroke={KP["leaf-mid"]}
            strokeWidth="3.4"
            strokeLinecap="round"
            fill="none"
            opacity="0.6"
            transform={`translate(${x} ${y}) scale(0.8)`}
          />
        ),
      )}
    </g>
  );
}

/** Sky and sea that reach past the edges of any screen. */
export function SkyAndSea({ horizon, width, height }: { horizon: number; width: number; height: number }) {
  return (
    <g>
      <defs>
        <linearGradient id="kp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={KP["sky-top"]} />
          <stop offset="1" stopColor={KP.sky} />
        </linearGradient>
        <linearGradient id="kp-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={KP["ocean-light"]} />
          <stop offset="1" stopColor={KP.ocean} />
        </linearGradient>
      </defs>
      <rect x={-FAR} y={-FAR} width={width + FAR * 2} height={FAR + 1} fill={KP["sky-top"]} />
      <rect x={-FAR} y="0" width={width + FAR * 2} height={horizon + 1} fill="url(#kp-sky)" />
      <rect x={-FAR} y={horizon} width={width + FAR * 2} height={height - horizon + 1} fill="url(#kp-sea)" />
      <rect x={-FAR} y={height} width={width + FAR * 2} height={FAR} fill={KP.ocean} />
    </g>
  );
}

export function IslandGround({ layout, taken }: { layout: SceneLayout; /** Where treasures stand. */ taken: ReadonlyArray<Spot> }) {
  const { width, height, horizon, island, places, plaza, placeScale, shape } = layout;
  const doors = places.map((p) => ({ x: p.x + (PLACE_W * placeScale) / 2, y: p.y + PLACE_H * placeScale * 0.72 }));
  const left = island.cx - island.rx;
  const right = island.cx + island.rx;
  const bottom = island.cy + island.ry;
  return (
    <g>
      <SkyAndSea horizon={horizon} width={width} height={height} />
      {shape === "landscape" && (
        <g>
          <Cloud x={470} y={44} s={0.85} drift />
          <Cloud x={840} y={92} s={0.6} />
          <Cloud x={-120} y={70} />
          <Cloud x={1150} y={60} />
        </g>
      )}
      {shape === "portrait" && (
        <g>
          <Cloud x={560} y={118} s={0.7} drift />
          <Cloud x={120} y={128} s={0.6} />
        </g>
      )}
      <path d={shore(island, 32)} fill={KP["ocean-light"]} opacity="0.75" />
      <path d={shore(island, 15)} fill={KP.white} opacity="0.75" />
      <path d={shore(island, 4)} fill={KP["sand-deep"]} />
      <path d={shore(island, -3)} fill={KP.sand} />
      <path d={shore(island, -25)} fill={KP["grass-deep"]} />
      <path d={shore(island, -32)} fill={KP.grass} />
      <Meadow layout={layout} taken={taken} />
      {/* Paths from the middle to every place. */}
      {[[KP["sand-deep"], 38], [KP.sand, 29]].map(([color, w]) => (
        <g key={w} stroke={color as string} strokeWidth={w as number} strokeLinecap="round" fill="none">
          {shape === "phone" ? (
            <path d={`M${doors[0].x} ${doors[0].y} V${bottom - 40}`} />
          ) : (
            doors.map((d) => (
              <path key={`${d.x}-${d.y}`} d={`M${plaza.x} ${plaza.y} Q${(plaza.x + d.x) / 2} ${plaza.y + 24} ${d.x} ${d.y}`} />
            ))
          )}
          {shape !== "phone" && <path d={`M${plaza.x} ${plaza.y} Q${plaza.x - 46} ${(plaza.y + bottom) / 2 - 60} ${plaza.x} ${(plaza.y + bottom) / 2} T${plaza.x} ${bottom - 22}`} />}
        </g>
      ))}
      {shape === "landscape" && (
        <g>
          <Palm x={left + 26} y={bottom - 44} />
          <Palm x={right - 26} y={bottom - 44} flip />
          <Starfish x={left + 296} y={bottom - 12} />
          <Starfish x={right - 236} y={bottom - 13} />
        </g>
      )}
      {shape === "portrait" && (
        <g>
          <Palm x={left + 26} y={bottom - 24} />
          <Palm x={right - 26} y={bottom - 24} flip />
          <Starfish x={left + 230} y={bottom - 12} />
        </g>
      )}
      {shape === "phone" && <Starfish x={90} y={bottom - 12} />}
      {[
        { x: left - 90, y: horizon + 60 }, { x: right + 50, y: horizon + 90 }, { x: 330, y: bottom + 34 },
        { x: width - 390, y: bottom + 40 }, { x: left - 140, y: bottom - 90 }, { x: right + 90, y: bottom - 150 },
      ].map((w) => <Wave key={`${w.x}-${w.y}`} {...w} />)}
    </g>
  );
}

/** A full screen sea view behind login, rest and the challenge. Calm leaves out the sun,
 * the far island and the trees, so nothing competes with a question. */
export function SeaBackdrop({ night = false, calm = false }: { night?: boolean; calm?: boolean }) {
  return (
    <svg
      className="absolute inset-0 w-full h-full"
      viewBox="0 0 1024 768"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden
      focusable="false"
    >
      {night ? (
        <g>
          <rect x={-FAR} y={-FAR} width={FAR * 3} height={FAR * 3} fill={KP["sky-dusk"]} />
          <rect x={-FAR} y={-FAR} width={FAR * 3} height={FAR + 260} fill={KP["sky-night"]} />
          <ellipse cx="512" cy="1230" rx="3600" ry="1000" fill={KP["sky-dusk"]} />
          <circle cx="630" cy="150" r="56" fill={KP["sun-light"]} />
          <circle cx="654" cy="132" r="48" fill={KP["sky-night"]} />
          {[[120, 90], [250, 170], [380, 70], [520, 90], [780, 80], [930, 220], [70, 240], [840, 190], [460, 200]].map(([x, y], i) => (
            <circle key={x} cx={x} cy={y} r={i % 3 ? 3.5 : 5.5} fill={KP.cream} />
          ))}
        </g>
      ) : (
        <g>
          <SkyAndSea horizon={470} width={1024} height={768} />
          {!calm && (
            <g>
              <circle cx="880" cy="110" r="96" fill={KP.cream} opacity="0.45" />
              <circle cx="880" cy="110" r="62" fill={KP.sun} />
              <Cloud x={150} y={110} s={1.25} drift />
              {/* The island, far away. */}
              <path d="M610 472 Q650 408 716 424 Q770 366 838 418 Q900 406 936 472Z" fill={KP.leaf} />
              <path d="M700 472 Q756 396 812 472Z" fill={KP.sun} />
              <path d="M590 474 H956 Q940 484 773 484 Q606 484 590 474Z" fill={KP.sand} />
            </g>
          )}
          <Cloud x={960} y={270} s={1.05} />
          <Cloud x={70} y={300} s={0.8} />
          <Wave x={120} y={530} />
          <Wave x={470} y={512} />
          <Wave x={860} y={540} />
        </g>
      )}
      <ellipse cx="512" cy="2618" rx="3600" ry="2000" fill={night ? KP["leaf-deep"] : KP["sand-deep"]} />
      <ellipse cx="512" cy="2634" rx="3600" ry="2000" fill={night ? KP["leaf-mid"] : KP.sand} />
      {!night && !calm && (
        <g>
          <Palm x={66} y={690} s={1.9} />
          <Palm x={962} y={690} s={1.9} flip />
          <Starfish x={250} y={716} />
          <Starfish x={790} y={730} />
        </g>
      )}
    </svg>
  );
}
