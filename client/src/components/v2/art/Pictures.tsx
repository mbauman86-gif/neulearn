/**
 * Small pictures drawn in the island style: things to count, things words mean, and one
 * picture per kind of skill. Each picture fills a 100 by 100 box.
 *
 * Decorative. Whatever shows a picture also carries the word and says it.
 */
import type { ReactNode } from "react";
import { KP } from "@/lib/kpColors";

// ---------- animals ----------

type Animal = {
  coat: string;
  ears: "pointy" | "floppy" | "long" | "round" | "big" | "none";
  inner?: string;
  muzzle?: string;
  extra?: ReactNode;
};

function Face({ coat, ears, inner = KP.blush, muzzle = KP.cream, extra }: Animal) {
  return (
    <g>
      {ears === "pointy" && [1, -1].map((s) => (
        <g key={s} transform={s < 0 ? "translate(100 0) scale(-1 1)" : undefined}>
          <path d="M16 48 L20 10 L48 28Z" fill={coat} strokeLinejoin="round" stroke={coat} strokeWidth="6" />
          <path d="M23 36 L25 19 L38 28Z" fill={inner} />
        </g>
      ))}
      {ears === "long" && [38, 62].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="22" rx="10" ry="23" fill={coat} />
          <ellipse cx={x} cy="22" rx="5" ry="16" fill={inner} />
        </g>
      ))}
      {ears === "round" && [22, 78].map((x) => (
        <g key={x}>
          <circle cx={x} cy="28" r="17" fill={coat} />
          <circle cx={x} cy="28" r="9.5" fill={inner} />
        </g>
      ))}
      {ears === "big" && [14, 86].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="46" rx="20" ry="25" fill={coat} />
          <ellipse cx={x} cy="46" rx="12" ry="16" fill={inner} />
        </g>
      ))}
      <ellipse cx="50" cy="57" rx="36" ry="33" fill={coat} />
      {ears === "floppy" && [[16, 12], [84, -12]].map(([x, tilt]) => (
        <ellipse key={x} cx={x} cy="50" rx="11" ry="25" fill={inner} transform={`rotate(${tilt} ${x} 30)`} />
      ))}
      <ellipse cx="50" cy="70" rx="19" ry="14" fill={muzzle} />
      {[36, 64].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="51" rx="5" ry="6.5" fill={KP.ink} />
          <circle cx={x + 1.6} cy="48.6" r="1.9" fill={KP.white} />
        </g>
      ))}
      {extra ?? (
        <g>
          <ellipse cx="50" cy="64" rx="5.5" ry="4" fill={KP.ink} />
          <path d="M42 71 Q46 77 50 71 Q54 77 58 71" stroke={KP.ink} strokeWidth="2.6" strokeLinecap="round" fill="none" />
        </g>
      )}
    </g>
  );
}

const cat = <Face coat={KP.mane} ears="pointy" />;
const dog = <Face coat={KP["bark-light"]} ears="floppy" inner={KP.bark} />;
const bunny = <Face coat={KP.white} ears="long" inner={KP.pink} muzzle={KP.cream} />;
const pig = (
  <Face
    coat={KP.pink}
    ears="pointy"
    muzzle={KP.pink}
    extra={(
      <g>
        <ellipse cx="50" cy="68" rx="14" ry="10" fill={KP["coral-light"]} />
        <circle cx="45" cy="68" r="2.8" fill={KP.ink} />
        <circle cx="55" cy="68" r="2.8" fill={KP.ink} />
      </g>
    )}
  />
);

// ---------- things ----------

const wheel = (x: number) => (
  <g>
    <circle cx={x} cy="76" r="11" fill={KP.ink} />
    <circle cx={x} cy="76" r="4.5" fill={KP.stone} />
  </g>
);

export function Heart({ color = KP.coral }: { color?: string }) {
  return (
    <g>
      <path d="M50 88 C8 60 10 22 32 20 C42 19 50 28 50 35 C50 28 58 19 68 20 C90 22 92 60 50 88Z" fill={color} />
      <ellipse cx="31" cy="37" rx="6" ry="9" fill={KP.white} opacity="0.45" transform="rotate(28 31 37)" />
    </g>
  );
}

const star = (
  <path
    d="M50 10 L61 37 L90 39 L68 58 L75 87 L50 71 L25 87 L32 58 L10 39 L39 37Z"
    fill={KP.sun}
    stroke={KP["sun-deep"]}
    strokeWidth="5"
    strokeLinejoin="round"
  />
);

const block = (x: number, y: number, color: string, text: string) => (
  <g>
    <rect x={x} y={y + 4} width="40" height="40" rx="9" fill={KP.ink} opacity="0.18" />
    <rect x={x} y={y} width="40" height="40" rx="9" fill={color} />
    <text x={x + 20} y={y + 30} textAnchor="middle" fontSize="28" fontWeight="700" fill={KP.ink} fontFamily="Atkinson Hyperlegible, Nunito, sans-serif">
      {text}
    </text>
  </g>
);

const friend = (x: number, shirt: string, skin: string, hair: string) => (
  <g>
    <path d={`M${x - 17} 88 Q${x - 17} 58 ${x} 58 Q${x + 17} 58 ${x + 17} 88Z`} fill={shirt} />
    <circle cx={x} cy="42" r="17" fill={skin} />
    <path d={`M${x - 17} 40 Q${x - 15} 21 ${x} 22 Q${x + 15} 21 ${x + 17} 40 Q${x} 29 ${x - 17} 40Z`} fill={hair} />
    <circle cx={x - 6} cy="43" r="2.3" fill={KP.ink} />
    <circle cx={x + 6} cy="43" r="2.3" fill={KP.ink} />
    <path d={`M${x - 5} 49 Q${x} 54 ${x + 5} 49`} stroke={KP.ink} strokeWidth="2.2" strokeLinecap="round" fill="none" />
  </g>
);

const PICTURES: Record<string, ReactNode> = {
  // Things to count
  apple: (
    <g>
      <path d="M50 30 C34 16 10 26 12 54 C14 80 34 94 50 86 C66 94 86 80 88 54 C90 26 66 16 50 30Z" fill={KP.coral} />
      <path d="M50 30 Q50 16 58 9" stroke={KP["bark-deep"]} strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M55 20 Q70 6 82 16 Q72 28 55 20Z" fill={KP.leaf} />
      <ellipse cx="28" cy="46" rx="6" ry="10" fill={KP.white} opacity="0.5" transform="rotate(18 28 46)" />
    </g>
  ),
  star,
  duck: (
    <g>
      <path d="M12 60 Q10 48 22 54 Q44 64 58 54 Q90 52 88 70 Q84 88 52 88 Q18 88 12 60Z" fill={KP.sun} />
      <circle cx="64" cy="38" r="22" fill={KP.sun} />
      <path d="M82 34 Q98 36 97 42 Q92 48 80 45Z" fill={KP.coral} />
      <circle cx="70" cy="33" r="4" fill={KP.ink} />
      <circle cx="71.4" cy="31.6" r="1.4" fill={KP.white} />
      <path d="M34 66 Q48 80 64 68 Q52 60 34 66Z" fill={KP["sun-deep"]} />
    </g>
  ),
  flower: (
    <g>
      <path d="M50 60 V94" stroke={KP["leaf-mid"]} strokeWidth="7" strokeLinecap="round" />
      <path d="M50 84 Q66 70 76 78 Q68 90 50 86Z" fill={KP.leaf} />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <ellipse key={a} cx="50" cy="22" rx="11" ry="15" fill={KP.berry} transform={`rotate(${a} 50 40)`} />
      ))}
      <circle cx="50" cy="40" r="11" fill={KP.sun} />
    </g>
  ),
  ball: (
    <g>
      <circle cx="50" cy="50" r="38" fill={KP.ocean} />
      <path d="M50 12 Q26 50 50 88 Q74 50 50 12Z" fill={KP.sun} />
      <path d="M12 50 Q50 34 88 50 Q50 66 12 50Z" fill={KP.coral} opacity="0.92" />
      <ellipse cx="34" cy="28" rx="8" ry="5" fill={KP.white} opacity="0.6" transform="rotate(-35 34 28)" />
    </g>
  ),
  fish: (
    <g>
      <path d="M66 50 L94 28 Q88 50 94 72Z" fill={KP["coral-deep"]} />
      <path d="M8 50 Q34 16 72 50 Q34 84 8 50Z" fill={KP.coral} />
      <path d="M40 30 Q50 50 40 70" stroke={KP["coral-light"]} strokeWidth="6" fill="none" strokeLinecap="round" />
      <circle cx="25" cy="46" r="5" fill={KP.ink} />
      <circle cx="26.6" cy="44.4" r="1.8" fill={KP.white} />
    </g>
  ),

  // Animals
  cat,
  kitten: cat,
  dog,
  puppy: dog,
  pup: dog,
  bunny,
  pig,
  fox: <Face coat={KP.mane} ears="pointy" inner={KP["bark-deep"]} muzzle={KP.white} />,
  chick: chickFace(),
  small: <g transform="translate(15 22) scale(0.7)"><Face coat={KP.stone} ears="round" inner={KP.pink} /></g>,
  big: (
    <Face
      coat={KP["stone-deep"]}
      ears="big"
      inner={KP.pink}
      muzzle={KP["stone-deep"]}
      extra={<path d="M50 60 Q50 84 62 90" stroke={KP.stone} strokeWidth="13" strokeLinecap="round" fill="none" />}
    />
  ),
  tall: (
    <g>
      <path d="M42 96 L45 34 H60 L64 96Z" fill={KP.sun} />
      <circle cx="51" cy="62" r="5" fill={KP["bark-light"]} />
      <circle cx="57" cy="80" r="5.5" fill={KP["bark-light"]} />
      <path d="M46 14 V4 M58 14 V4" stroke={KP["bark-light"]} strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="34" cy="16" rx="9" ry="5" fill={KP["sun-deep"]} />
      <ellipse cx="70" cy="16" rx="9" ry="5" fill={KP["sun-deep"]} />
      <ellipse cx="52" cy="27" rx="17" ry="18" fill={KP.sun} />
      <ellipse cx="52" cy="37" rx="11" ry="8" fill={KP["fur-light"]} />
      <circle cx="45" cy="23" r="3" fill={KP.ink} />
      <circle cx="59" cy="23" r="3" fill={KP.ink} />
    </g>
  ),
  fast: (
    <g>
      <path d="M22 38 Q40 50 54 32 L86 58 Q92 72 80 74 H22 Q16 56 22 38Z" fill={KP.ocean} />
      <path d="M16 72 H86 Q86 84 76 84 H24 Q16 84 16 72Z" fill={KP.cream} />
      <path d="M52 46 L62 40 M60 53 L70 47" stroke={KP.white} strokeWidth="5" strokeLinecap="round" />
      <path d="M2 48 H12 M0 60 H11" stroke={KP["stone-deep"]} strokeWidth="5" strokeLinecap="round" />
    </g>
  ),

  // Things words mean
  hat: (
    <g>
      <ellipse cx="50" cy="78" rx="44" ry="11" fill={KP["ocean-deep"]} />
      <path d="M26 76 L29 28 Q50 18 71 28 L74 76 Q50 86 26 76Z" fill={KP["ocean-mid"]} />
      <path d="M27 62 Q50 73 73 62 L74 76 Q50 86 26 76Z" fill={KP.coral} />
    </g>
  ),
  sun: (
    <g>
      {Array.from({ length: 8 }, (_, i) => (
        <path key={i} d="M50 4 L57 20 H43Z" fill={KP["sun-deep"]} transform={`rotate(${i * 45} 50 50)`} />
      ))}
      <circle cx="50" cy="50" r="27" fill={KP.sun} />
      <circle cx="42" cy="47" r="3" fill={KP.ink} />
      <circle cx="58" cy="47" r="3" fill={KP.ink} />
      <path d="M41 56 Q50 65 59 56" stroke={KP.ink} strokeWidth="3" strokeLinecap="round" fill="none" />
    </g>
  ),
  bed: (
    <g>
      <rect x="8" y="22" width="10" height="66" rx="5" fill={KP.bark} />
      <rect x="82" y="46" width="10" height="42" rx="5" fill={KP.bark} />
      <rect x="14" y="58" width="72" height="20" rx="6" fill={KP["bark-light"]} />
      <rect x="18" y="40" width="26" height="20" rx="8" fill={KP.white} />
      <path d="M40 46 Q64 38 84 50 V66 H38Z" fill={KP.ocean} />
    </g>
  ),
  cup: (
    <g>
      <path d="M72 38 Q96 36 90 56 Q86 70 68 68" stroke={KP["coral-deep"]} strokeWidth="8" fill="none" strokeLinecap="round" />
      <path d="M18 26 H76 L70 80 Q47 92 24 80Z" fill={KP.coral} />
      <ellipse cx="47" cy="26" rx="29" ry="8" fill={KP["ocean-light"]} />
    </g>
  ),
  bus: (
    <g>
      <rect x="6" y="24" width="88" height="50" rx="11" fill={KP.sun} />
      {[14, 36, 58].map((x) => <rect key={x} x={x} y="33" width="17" height="16" rx="4" fill={KP["ocean-light"]} />)}
      <path d="M80 33 H94 V52 H80Z" fill={KP["ocean-light"]} />
      <rect x="6" y="56" width="88" height="6" fill={KP["sun-deep"]} />
      {wheel(26)}
      {wheel(74)}
    </g>
  ),
  van: (
    <g>
      <path d="M8 34 Q8 26 18 26 H62 Q72 26 80 42 L92 52 V74 H8Z" fill={KP.leaf} />
      <path d="M62 34 Q70 36 76 49 H62Z" fill={KP["ocean-light"]} />
      <rect x="18" y="34" width="34" height="15" rx="4" fill={KP["leaf-light"]} />
      {wheel(28)}
      {wheel(72)}
    </g>
  ),
  map: (
    <g>
      <path d="M10 26 L36 16 L64 26 L90 16 V76 L64 86 L36 76 L10 86Z" fill={KP.sand} />
      <path d="M36 16 V76 L64 86 V26Z" fill={KP["sand-deep"]} opacity="0.55" />
      <path d="M22 66 Q34 48 48 56 Q62 62 72 42" stroke={KP.coral} strokeWidth="5" strokeDasharray="7 7" strokeLinecap="round" fill="none" />
      <path d="M68 32 L78 42 M78 32 L68 42" stroke={KP["coral-deep"]} strokeWidth="5" strokeLinecap="round" />
    </g>
  ),
  mop: (
    <g>
      <path d="M66 6 L48 58" stroke={KP.bark} strokeWidth="7" strokeLinecap="round" />
      <path d="M30 56 Q48 46 64 60 L70 90 Q62 82 56 92 Q50 82 42 92 Q36 82 24 88Z" fill={KP["ocean-light"]} />
      <path d="M38 62 L34 84 M50 60 L49 86 M59 64 L62 84" stroke={KP["ocean-mid"]} strokeWidth="3" strokeLinecap="round" />
    </g>
  ),
  heart: <Heart />,
  hug: <Heart color={KP.pink} />,
  tree: (
    <g>
      <rect x="43" y="56" width="14" height="38" rx="5" fill={KP.bark} />
      <circle cx="32" cy="46" r="21" fill={KP["leaf-mid"]} />
      <circle cx="68" cy="46" r="21" fill={KP["leaf-mid"]} />
      <circle cx="50" cy="32" r="25" fill={KP.leaf} />
    </g>
  ),
  water: (
    <g>
      <path d="M50 8 Q82 48 78 64 Q74 90 50 90 Q26 90 22 64 Q18 48 50 8Z" fill={KP.ocean} />
      <path d="M34 62 Q36 76 48 80" stroke={KP.white} strokeWidth="6" strokeLinecap="round" fill="none" opacity="0.7" />
    </g>
  ),
  seed: (
    <g>
      <ellipse cx="50" cy="82" rx="40" ry="12" fill={KP.bark} />
      <path d="M50 78 V48" stroke={KP["leaf-mid"]} strokeWidth="6" strokeLinecap="round" />
      <path d="M50 52 Q28 48 26 26 Q48 26 50 52Z" fill={KP.leaf} />
      <path d="M50 46 Q56 22 80 24 Q76 46 50 46Z" fill={KP["leaf-light"]} />
    </g>
  ),
  rock: (
    <g>
      <path d="M12 76 Q10 48 34 40 Q48 20 68 36 Q92 44 90 76 Q50 90 12 76Z" fill={KP["stone-deep"]} />
      <path d="M28 54 Q38 34 54 36 Q44 46 40 58Z" fill={KP.stone} />
    </g>
  ),
  smile: (
    <g>
      <circle cx="50" cy="50" r="38" fill={KP.sun} />
      <ellipse cx="37" cy="42" rx="4.5" ry="6.5" fill={KP.ink} />
      <ellipse cx="63" cy="42" rx="4.5" ry="6.5" fill={KP.ink} />
      <path d="M30 57 Q50 82 70 57Z" fill={KP["bark-deep"]} />
      <circle cx="25" cy="56" r="5" fill={KP.blush} />
      <circle cx="75" cy="56" r="5" fill={KP.blush} />
    </g>
  ),
  think: (
    <g>
      <circle cx="34" cy="42" r="20" fill={KP.white} />
      <circle cx="62" cy="38" r="24" fill={KP.white} />
      <circle cx="52" cy="54" r="20" fill={KP.white} />
      <circle cx="28" cy="76" r="8" fill={KP.white} />
      <circle cx="16" cy="90" r="4.5" fill={KP.white} />
      <g transform="translate(34 24) scale(0.36)"><Heart /></g>
    </g>
  ),
  yes: (
    <g>
      <circle cx="50" cy="50" r="40" fill={KP.leaf} />
      <path d="M30 52 L45 66 L71 36" stroke={KP.ink} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </g>
  ),
  no: (
    <g>
      <circle cx="50" cy="50" r="40" fill={KP.berry} />
      <path d="M30 50 H70" stroke={KP.ink} strokeWidth="11" strokeLinecap="round" />
    </g>
  ),

  // Kinds of skill
  numbers: <g>{block(6, 46, KP.sun, "1")}{block(54, 46, KP["ocean-light"], "2")}{block(30, 4, KP["coral-light"], "3")}</g>,
  adding: (
    <g>
      <g transform="translate(0 24) scale(0.4)">{appleSmall()}</g>
      <g transform="translate(60 24) scale(0.4)">{appleSmall()}</g>
      <path d="M50 36 V54 M41 45 H59" stroke={KP.ink} strokeWidth="6" strokeLinecap="round" />
      <path d="M14 76 H86" stroke={KP["sun-deep"]} strokeWidth="9" strokeLinecap="round" />
    </g>
  ),
  shapes: (
    <g>
      <path d="M50 8 L74 48 H26Z" fill={KP.coral} strokeLinejoin="round" stroke={KP.coral} strokeWidth="5" />
      <rect x="10" y="56" width="36" height="36" rx="6" fill={KP.ocean} />
      <circle cx="73" cy="74" r="19" fill={KP.sun} />
    </g>
  ),
  measure: (
    <g>
      <rect x="6" y="54" width="88" height="28" rx="7" fill={KP.sun} />
      {[18, 30, 42, 54, 66, 78].map((x, i) => (
        <path key={x} d={`M${x} 54 V${i % 2 ? 72 : 64}`} stroke={KP.ink} strokeWidth="4" strokeLinecap="round" />
      ))}
      <path d="M10 34 H88 M10 34 L20 25 M10 34 L20 43 M88 34 L78 25 M88 34 L78 43" stroke={KP["ocean-mid"]} strokeWidth="6" strokeLinecap="round" fill="none" />
    </g>
  ),
  letters: <g>{block(4, 12, KP["coral-light"], "A")}{block(56, 12, KP["leaf-light"], "B")}{block(30, 54, KP["berry-light"], "C")}</g>,
  rhyme: (
    <g>
      <g transform="translate(0 30) scale(0.5)">{cat}</g>
      <g transform="translate(50 30) scale(0.5)">{hatSmall()}</g>
      <path d="M26 22 Q50 2 74 22" stroke={KP["berry-deep"]} strokeWidth="6" strokeLinecap="round" fill="none" />
    </g>
  ),
  book: (
    <g>
      <path d="M50 28 Q30 14 8 22 V78 Q30 70 50 84 Q70 70 92 78 V22 Q70 14 50 28Z" fill={KP["ocean-mid"]} />
      <path d="M50 32 Q32 20 14 27 V71 Q32 64 50 76Z" fill={KP.cream} />
      <path d="M50 32 Q68 20 86 27 V71 Q68 64 50 76Z" fill={KP.white} />
      <path d="M22 38 Q32 35 42 41 M22 50 Q32 47 42 53" stroke={KP["stone-deep"]} strokeWidth="4" strokeLinecap="round" fill="none" />
      <g transform="translate(56 34) scale(0.24)"><Heart /></g>
    </g>
  ),
  friends: <g>{friend(27, KP.ocean, KP["bark-light"], KP["bark-deep"])}{friend(73, KP.leaf, KP["fur-light"], KP.mane)}<g transform="translate(39 2) scale(0.22)"><Heart /></g></g>,
  look: (
    <g>
      <path d="M62 62 L88 88" stroke={KP.bark} strokeWidth="13" strokeLinecap="round" />
      <circle cx="42" cy="42" r="32" fill={KP["ocean-light"]} />
      <circle cx="42" cy="42" r="32" fill="none" stroke={KP["sun-deep"]} strokeWidth="8" />
      <path d="M42 58 Q24 46 34 28 Q58 28 52 48 Q50 56 42 58Z" fill={KP.leaf} />
    </g>
  ),
  lantern: (
    <g>
      <path d="M34 22 Q50 2 66 22" stroke={KP["bark-deep"]} strokeWidth="5" fill="none" />
      <rect x="28" y="20" width="44" height="10" rx="5" fill={KP["bark-deep"]} />
      <rect x="32" y="30" width="36" height="46" rx="8" fill={KP["sun-light"]} />
      <path d="M50 40 Q62 56 50 68 Q38 56 50 40Z" fill={KP["sun-deep"]} />
      <rect x="26" y="74" width="48" height="12" rx="6" fill={KP["bark-deep"]} />
    </g>
  ),
};

// Pieces used inside other pictures above.
function appleSmall() {
  return (
    <g>
      <path d="M50 30 C34 16 10 26 12 54 C14 80 34 94 50 86 C66 94 86 80 88 54 C90 26 66 16 50 30Z" fill={KP.coral} />
      <path d="M55 20 Q70 6 82 16 Q72 28 55 20Z" fill={KP.leaf} />
    </g>
  );
}

function hatSmall() {
  return (
    <g>
      <ellipse cx="50" cy="78" rx="44" ry="11" fill={KP["ocean-deep"]} />
      <path d="M26 76 L29 28 Q50 18 71 28 L74 76 Q50 86 26 76Z" fill={KP["ocean-mid"]} />
      <path d="M27 62 Q50 73 73 62 L74 76 Q50 86 26 76Z" fill={KP.coral} />
    </g>
  );
}

function chickFace() {
  return (
    <g>
      <circle cx="50" cy="56" r="33" fill={KP.sun} />
      <path d="M46 24 Q42 10 50 14 Q58 8 55 24Z" fill={KP["sun-deep"]} />
      <circle cx="38" cy="50" r="4.5" fill={KP.ink} />
      <circle cx="62" cy="50" r="4.5" fill={KP.ink} />
      <path d="M42 60 H58 L50 71Z" fill={KP.coral} />
    </g>
  );
}

/** True when there is a drawing for this word. */
export function hasPicture(word: string): boolean {
  return Object.prototype.hasOwnProperty.call(PICTURES, word.trim().toLowerCase());
}

/**
 * Round 8: picture-first answers for a pre-reader. Numbers up to 20 always show
 * countable dots (AnswerTiles draws those itself once pictureMode is on). Word
 * options only turn picture mode on when every option has a drawing, so a child never
 * sees some tiles pictured and others not within the same question.
 */
export function answerPictureMode(options: ReadonlyArray<string>, preReader: boolean): boolean {
  if (!preReader || options.length === 0) return false;
  if (options.every((o) => /^\d{1,3}$/.test(o.trim()))) return true;
  return options.every((o) => hasPicture(o));
}

export function Picture({ name, className = "w-full h-full" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false">
      {PICTURES[name.trim().toLowerCase()] ?? star}
    </svg>
  );
}

// First match wins. Works on the curriculum name, which says more than the kid name.
const SKILL_PICTURES: Array<[RegExp, string]> = [
  [/rhym/, "rhyme"],
  [/shape|geometr|circle|square|solid|2d|3d/, "shapes"],
  [/measur|length|weight|compare.*(size|object)|time|clock/, "measure"],
  [/add|subtract|sum|plus|minus|make 10|fact|word problem|equation/, "adding"],
  [/count|number|digit|place value|ten|one[- _]to[- _]one|cardinal/, "numbers"],
  [/letter|sound|phon|vowel|consonant|digraph|blend|cvc|syllable|spell|alphabet/, "letters"],
  [/share|friend|kind|help|turn|include|forgiv|love/, "friends"],
];

const SUBJECT_PICTURES: Record<string, string> = {
  MATH: "numbers",
  READING: "book",
  CHARACTER: "heart",
  SCIENCE: "look",
};

/** Which picture stands for a skill, on a sign and beside the lesson goal. */
export function skillPicture(skillName: string | undefined, subject: string | undefined): string {
  if (!subject) return "lantern";
  const name = (skillName ?? "").toLowerCase();
  const match = SKILL_PICTURES.find(([pattern]) => pattern.test(name))?.[1];
  // "Counting syllables" belongs to reading, so a number picture only stands for math.
  const mathOnly = ["shapes", "measure", "adding", "numbers"];
  if (match && !(subject !== "MATH" && mathOnly.includes(match))) return match;
  return SUBJECT_PICTURES[subject] ?? "star";
}
