/**
 * IslandScene: the drawn island with real buttons on top.
 *
 *  - Every waiting queue item is a round picture sign standing in its place. A tap opens
 *    it. The little speaker under it says its name first.
 *  - A place with nothing waiting shows a glowing gate that opens something new there.
 *  - Tapping anywhere else in a place opens its first waiting item, or its gate.
 *  - Ari stands beside the first item in queue order.
 *
 * Presentational. TodayPage owns the data.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { KP } from "@/lib/kpColors";
import { TREASURES } from "@shared/treasures";
import type { PlaceSubject } from "@shared/places";
import { AriCub, type AriMood } from "../primitives/AriCub";
import { Picture, skillPicture } from "../art/Pictures";
import { TreasureArt } from "../art/TreasureArt";
import { IslandGround } from "./Seascape";
import { PLACE_H, PLACE_W, PlaceArt, QuietHillArt, SIGN_Y, type PlaceGrowth } from "./placeArt";
import { layoutFor, QUIET_HILL_H, QUIET_HILL_W, shapeFor, TREASURE_SIZE, type SceneLayout, type Shape } from "./layout";

export type QueueSection = "core" | "review" | "apply" | "devotional" | "stretch";

export interface IslandItem {
  readonly id: string;
  readonly section: QueueSection;
  /** Kid name, always spoken and never shown as something the child must read. */
  readonly title: string;
  readonly skillName?: string;
  readonly subject?: string;
}

export interface IslandPlace {
  readonly subject: PlaceSubject;
  readonly name: string;
  readonly growth: PlaceGrowth;
  readonly items: ReadonlyArray<IslandItem>;
}

export interface Homecoming {
  readonly subject: PlaceSubject;
  readonly newFlower: boolean;
  readonly grownSkillIds: ReadonlySet<string>;
}

export interface IslandSceneProps {
  readonly places: ReadonlyArray<IslandPlace>;
  readonly quietHill: { readonly item: IslandItem | null } | null;
  readonly treasures: ReadonlyArray<{ readonly id: string; readonly sparkles: number }>;
  /** Queue item Ari stands beside. */
  readonly ariItemId: string | null;
  readonly ariMood: AriMood;
  readonly invitation: PlaceSubject | null;
  readonly homecoming: Homecoming | null;
  /** The item or place being opened. Everything else waits. */
  readonly opening: string | null;
  /** Help is pointing at these. */
  readonly highlight?: "signs" | "gates" | null;
  readonly onOpenItem: (id: string) => void;
  readonly onHearItem: (item: IslandItem) => void;
  readonly onOpenGate: (subject: PlaceSubject) => void;
  readonly onQuietHill: () => void;
}

const RINGS: Record<QueueSection, string> = {
  core: "border-kp-sun-deep",
  review: "border-kp-ocean-mid",
  apply: "border-kp-coral",
  stretch: "border-kp-berry-deep",
  devotional: "border-nl-faith",
};

const FULL = "absolute left-0 top-0 origin-top-left";

function useScreenShape() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, size };
}

function Butterfly() {
  return (
    <svg viewBox="0 0 60 50" className="w-full h-full" aria-hidden>
      <path d="M30 26 Q8 -4 4 14 Q2 28 30 28Z" fill={KP.berry} />
      <path d="M30 26 Q52 -4 56 14 Q58 28 30 28Z" fill={KP.berry} />
      <path d="M30 28 Q8 34 14 44 Q22 50 30 30Z" fill={KP.coral} />
      <path d="M30 28 Q52 34 46 44 Q38 50 30 30Z" fill={KP.coral} />
      <ellipse cx="30" cy="27" rx="3" ry="12" fill={KP.ink} />
      <circle cx="13" cy="16" r="3.4" fill={KP.sun} />
      <circle cx="47" cy="16" r="3.4" fill={KP.sun} />
    </svg>
  );
}

function Paw() {
  return (
    <g fill={KP["mane-deep"]}>
      <ellipse cx="50" cy="70" rx="15" ry="12" />
      <circle cx="31" cy="55" r="6.5" />
      <circle cx="43" cy="46" r="7" />
      <circle cx="57" cy="46" r="7" />
      <circle cx="69" cy="55" r="6.5" />
    </g>
  );
}

function Sign({
  item, x, y, size, busy, opening, glow, onOpen, onHear,
}: {
  item: IslandItem; x: number; y: number; size: number; busy: boolean; opening: boolean; glow: boolean;
  onOpen: () => void; onHear: () => void;
}) {
  const speaker = 48;
  return (
    <div className="absolute" style={{ left: x - size / 2, top: y - size / 2, width: size, height: size + speaker - 12 }}>
      <span className="absolute left-1/2 -translate-x-1/2 w-3 rounded-full bg-kp-bark" style={{ top: size - 8, height: speaker }} aria-hidden />
      {(opening || glow) && (
        <span className="absolute -inset-3 rounded-full bg-kp-sun-light animate-kp-glow" style={{ height: size + 24 }} aria-hidden />
      )}
      <button
        type="button"
        onClick={onOpen}
        disabled={busy}
        aria-busy={opening}
        className={`relative block w-full rounded-full bg-kp-cream border-[6px] shadow-lg transition-transform active:translate-y-1 ${RINGS[item.section]}`}
        style={{ height: size, padding: size * 0.1 }}
        data-testid={`v2-queue-card-${item.section}`}
        data-item-id={item.id}
      >
        <Picture name={skillPicture(item.skillName, item.subject)} />
        <span className="sr-only">{item.title}</span>
        {item.section === "stretch" && (
          <svg viewBox="-12 -12 24 24" className="absolute -top-2 -right-2" style={{ width: size * 0.34 }} aria-hidden>
            <circle r="11" fill={KP.berry} />
            <path d="M0 -8 Q1.4 -1.4 8 0 Q1.4 1.4 0 8 Q-1.4 1.4 -8 0 Q-1.4 -1.4 0 -8Z" fill={KP.cream} />
          </svg>
        )}
      </button>
      <button
        type="button"
        onClick={onHear}
        aria-label={`Hear: ${item.title}`}
        className="absolute left-1/2 -ml-6 w-12 h-12 rounded-full bg-kp-ocean-deep text-white border-b-4 border-kp-ink/40 flex items-center justify-center shadow transition-transform active:translate-y-0.5"
        style={{ top: size - 12 }}
        data-testid={`v2-queue-card-${item.section}-speaker`}
      >
        <Volume2 size={24} strokeWidth={2.6} aria-hidden />
      </button>
    </div>
  );
}

function Gate({
  place, x, y, busy, opening, onOpen,
}: { place: IslandPlace; x: number; y: number; busy: boolean; opening: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={busy}
      aria-label={`Find something new in ${place.name}`}
      className="absolute w-[112px] h-[124px] transition-transform active:translate-y-1"
      style={{ left: x - 56, top: y - 66 }}
      data-testid={`v2-area-more-${place.subject.toLowerCase()}`}
    >
      <svg viewBox="0 0 100 110" className="w-full h-full overflow-visible" aria-hidden>
        <ellipse cx="50" cy="60" rx="52" ry="54" fill={KP["sun-light"]} className="kp-from-middle animate-kp-glow" />
        <path d="M12 106 V52 Q12 8 50 8 Q88 8 88 52 V106Z" fill={KP.bark} />
        <path d="M22 106 V54 Q22 19 50 19 Q78 19 78 54 V106Z" fill={opening ? KP.sun : KP.cream} />
        <Paw />
        <circle cx="50" cy="9" r="8" fill={KP.coral} />
        <ellipse cx="50" cy="106" rx="46" ry="5" fill={KP["bark-deep"]} />
      </svg>
    </button>
  );
}

/** Slots across a place for its signs, with one for Ari when he is here. */
function slotsFor(count: number, ariHere: boolean, width: number) {
  const slots = count + (ariHere ? 1 : 0);
  const gap = Math.min(116, (width - 8) / slots);
  const start = width / 2 - ((slots - 1) * gap) / 2;
  const centers = Array.from({ length: slots }, (_, i) => start + i * gap);
  return {
    ari: ariHere ? centers[0] : null,
    signs: ariHere ? centers.slice(1) : centers,
    size: Math.max(64, Math.min(96, gap - 8)),
  };
}

export function IslandScene(props: IslandSceneProps) {
  const {
    quietHill, treasures, ariItemId, ariMood, invitation, homecoming, opening, highlight,
    onOpenItem, onHearItem, onOpenGate, onQuietHill,
  } = props;
  const { ref, size } = useScreenShape();
  const shape: Shape = shapeFor(size.width, size.height);

  // On a phone the island is a path to walk down, so waiting places come first.
  const places = useMemo(() => {
    if (shape !== "phone") return props.places;
    return [...props.places].sort((a, b) => Number(b.items.length > 0) - Number(a.items.length > 0));
  }, [props.places, shape]);

  const layout: SceneLayout = useMemo(
    () => layoutFor(shape, places.length, quietHill !== null),
    [shape, places.length, quietHill !== null],
  );
  const scale =
    shape === "phone" ? size.width / layout.width : Math.min(size.width / layout.width, size.height / layout.height);
  const offsetX = (size.width - layout.width * scale) / 2;
  const offsetY = shape === "phone" ? 0 : (size.height - layout.height * scale) / 2;

  const boxes = places.map((place, i) => ({
    place,
    x: layout.places[i].x,
    y: layout.places[i].y,
    width: PLACE_W * layout.placeScale,
    height: PLACE_H * layout.placeScale,
  }));

  const placed = treasures.flatMap((t) => {
    const spot = layout.treasures[TREASURES.findIndex((x) => x.id === t.id)];
    return spot ? [{ ...t, spot }] : [];
  });

  // Coming home: the view moves to the place that grew, then back out.
  const [focus, setFocus] = useState<PlaceSubject | null>(null);
  const homeSubject = homecoming?.subject ?? null;
  useEffect(() => {
    if (!homeSubject) return;
    const box = boxes.find((b) => b.place.subject === homeSubject);
    if (!box) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (shape === "phone") {
      ref.current?.scrollTo({ top: Math.max(0, box.y * scale - 120), behavior: calm ? "auto" : "smooth" });
      return;
    }
    if (calm) return;
    setFocus(homeSubject);
    const t = window.setTimeout(() => setFocus(null), 2600);
    return () => window.clearTimeout(t);
    // Only when a new homecoming starts, not on every resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeSubject]);

  const focused = focus ? boxes.find((b) => b.place.subject === focus) : undefined;
  const zoom = focused ? 1.45 : 1;
  const board = focused
    ? {
        x: size.width / 2 - (focused.x + focused.width / 2) * scale * zoom,
        y: size.height / 2 - (focused.y + focused.height / 2) * scale * zoom,
      }
    : { x: offsetX, y: offsetY };

  // Where Ari stands: by the first item, on Quiet Hill, or at home in the middle.
  const ariBox = boxes.find((b) => b.place.items.some((i) => i.id === ariItemId));
  const ariOnHill = !ariBox && !!quietHill?.item && quietHill.item.id === ariItemId;
  const ariSize = 104;
  const signY = SIGN_Y * layout.placeScale;
  const ariFoot = ariBox
    ? { x: ariBox.x + slotsFor(ariBox.place.items.length, true, ariBox.width).ari!, y: ariBox.y + signY + 70 }
    : ariOnHill
      ? { x: layout.quietHill.x - 4, y: layout.quietHill.y + QUIET_HILL_H + 4 }
      : layout.ariHome;

  /** Flowers grow beside what stands in a place, never under it. */
  const standingIn = (box: (typeof boxes)[number]) => {
    const ariHere = ariBox === box;
    const { ari, signs } = slotsFor(box.place.items.length, ariHere, box.width);
    const spots = box.place.items.length ? signs.map((x) => ({ x, radius: 30 })) : [{ x: box.width / 2, radius: 50 }];
    if (ari !== null) spots.push({ x: ari, radius: 44 });
    return spots.map(({ x, radius }) => ({ x: x / layout.placeScale, radius }));
  };

  const invited = boxes.find((b) => b.place.subject === invitation);
  const busy = opening !== null;

  return (
    <div
      ref={ref}
      className={`absolute inset-0 overflow-x-hidden ${shape === "phone" ? "overflow-y-auto overscroll-none" : "overflow-hidden"} bg-kp-sky-top`}
      data-testid="v2-island-scene"
      data-shape={shape}
    >
      <div className="relative" style={{ height: shape === "phone" ? layout.height * scale : "100%" }}>
        <div
          className={`${FULL} transition-transform duration-700 ease-in-out`}
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${board.x}px, ${board.y}px) scale(${scale * zoom})`,
          }}
        >
          <svg
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className={`${FULL} overflow-visible`}
            aria-hidden
            focusable="false"
          >
            <IslandGround layout={layout} taken={placed.map((t) => t.spot)} />
            {quietHill && (
              <g transform={`translate(${layout.quietHill.x} ${layout.quietHill.y})`}><QuietHillArt /></g>
            )}
            {boxes.map((box) => {
              const { place, x, y } = box;
              return (
                <g key={place.subject} transform={`translate(${x} ${y}) scale(${layout.placeScale})`}>
                  <PlaceArt
                    subject={place.subject}
                    growth={place.growth}
                    standing={standingIn(box)}
                    newFlower={homecoming?.subject === place.subject && homecoming.newFlower}
                    grownSkillIds={homecoming?.subject === place.subject ? homecoming.grownSkillIds : undefined}
                  />
                </g>
              );
            })}
          </svg>

          {placed.map(({ id, sparkles, spot }) => (
            <div
              key={id}
              className="absolute pointer-events-none animate-kp-pop"
              style={{ left: spot.x - TREASURE_SIZE / 2, top: spot.y - TREASURE_SIZE, width: TREASURE_SIZE, height: TREASURE_SIZE }}
              data-testid={`v2-placed-treasure-${id}`}
            >
              <TreasureArt id={id} sparkles={Math.min(sparkles, 1)} />
            </div>
          ))}

          {quietHill && (
            <button
              type="button"
              onClick={onQuietHill}
              disabled={busy}
              aria-label="Quiet Hill"
              className="absolute rounded-[60px]"
              style={{ left: layout.quietHill.x, top: layout.quietHill.y, width: QUIET_HILL_W, height: QUIET_HILL_H }}
              data-testid={quietHill.item ? "v2-queue-card-devotional" : "v2-quiet-hill"}
            >
              <span className="absolute left-1/2 -translate-x-1/2 bottom-1 whitespace-nowrap rounded-2xl bg-kp-bark-light px-4 py-0.5 font-kp font-extrabold text-[22px] text-kp-ink shadow">
                Quiet Hill
              </span>
            </button>
          )}

          {boxes.map(({ place, x, y, width, height }) => {
            const key = place.subject.toLowerCase();
            const { signs, size: signSize } = slotsFor(place.items.length, ariBox?.place === place, width);
            const open = () => (place.items[0] ? onOpenItem(place.items[0].id) : onOpenGate(place.subject));
            return (
              <div key={place.subject} className="absolute" style={{ left: x, top: y, width, height }} data-testid={`v2-place-${key}`}>
                <button
                  type="button"
                  onClick={open}
                  disabled={busy}
                  aria-label={place.name}
                  className="absolute inset-0 rounded-[48px]"
                  data-testid={`v2-area-${key}`}
                >
                  <span className="absolute left-1/2 -translate-x-1/2 -bottom-3 whitespace-nowrap rounded-2xl bg-kp-bark-light px-4 py-0.5 font-kp font-extrabold text-[24px] leading-[34px] text-kp-ink shadow-md">
                    {place.name}
                  </span>
                </button>
                {place.items.length > 0 ? (
                  place.items.map((item, i) => (
                    <Sign
                      key={item.id}
                      item={item}
                      x={signs[i]}
                      y={signY}
                      size={signSize}
                      busy={busy}
                      opening={opening === item.id}
                      glow={highlight === "signs"}
                      onOpen={() => onOpenItem(item.id)}
                      onHear={() => onHearItem(item)}
                    />
                  ))
                ) : (
                  <Gate
                    place={place}
                    x={width / 2}
                    y={signY + 6}
                    busy={busy}
                    opening={opening === place.subject || highlight === "gates"}
                    onOpen={() => onOpenGate(place.subject)}
                  />
                )}
              </div>
            );
          })}

          <div
            className="absolute pointer-events-none transition-all duration-700"
            style={{ left: ariFoot.x - ariSize / 2, top: ariFoot.y - ariSize, width: ariSize, height: ariSize }}
            data-testid="v2-island-ari"
          >
            <AriCub className="w-full h-full kp-sticker" mood={ariMood} />
          </div>

          {invited && (
            <div
              className="absolute w-16 h-14 pointer-events-none animate-kp-fly"
              style={{
                left: invited.x + invited.width / 2 + 64,
                top: invited.y - 4,
                ["--kp-fx" as string]: `${ariFoot.x - (invited.x + invited.width / 2 + 64)}px`,
                ["--kp-fy" as string]: `${ariFoot.y - ariSize - invited.y}px`,
              }}
              data-testid={`v2-invitation-${invited.place.subject.toLowerCase()}`}
            >
              <div className="w-full h-full animate-kp-bob"><Butterfly /></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
