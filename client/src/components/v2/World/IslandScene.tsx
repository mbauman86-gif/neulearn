/**
 * IslandScene: the drawn island with real buttons on top.
 *
 *  - Every waiting queue item is a round picture sign standing in its place. A tap opens
 *    it. The speaker under it says its name first. A place with more than three shows two
 *    and a "more" sign that opens them all in a roomy panel.
 *  - A place with nothing waiting shows an open starter sign that opens something new there.
 *  - Tapping anywhere else in a place opens its first waiting item, or its starter sign.
 *  - Ari stands beside the first item in queue order.
 *
 * Presentational. TodayPage owns the data.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Volume2, X } from "lucide-react";
import { KidButton } from "../primitives/KidButton";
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
  /** Round 8: something in this place was finished today, so its starter sign says "Find something new". */
  readonly finishedToday?: boolean;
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
  /** Speak "Let's start in <place>" for the open starter sign, without opening it. */
  readonly onHearGate: (subject: PlaceSubject) => void;
  readonly onQuietHill: () => void;
  readonly onSeeAll?: () => void;
  /** Space reserved at the top for the island header so signs are never behind it (px). */
  readonly insetTop?: number;
  /** Space reserved at the bottom for the toolbar so signs are never behind it (px). */
  readonly insetBottom?: number;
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

const SPEAKER = 64;
const OVERLAP = 12;

function Sign({
  item, x, y, size, busy, opening, glow, onOpen, onHear, flow = false,
}: {
  item: IslandItem; x: number; y: number; size: number; busy: boolean; opening: boolean; glow: boolean;
  onOpen: () => void; onHear: () => void; flow?: boolean;
}) {
  return (
    <div
      className={flow ? "relative shrink-0" : "absolute"}
      style={{ ...(flow ? {} : { left: x - size / 2, top: y - size / 2 }), width: size, height: size + SPEAKER - OVERLAP }}
    >
      <span className="absolute left-1/2 -translate-x-1/2 w-3 rounded-full bg-kp-bark" style={{ top: size - 8, height: SPEAKER }} aria-hidden />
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
        className="absolute left-1/2 -translate-x-1/2 rounded-full bg-kp-ocean-deep text-white border-b-4 border-kp-ink/40 flex items-center justify-center shadow active:translate-y-0.5"
        style={{ top: size - OVERLAP, width: SPEAKER, height: SPEAKER }}
        data-testid={`v2-queue-card-${item.section}-speaker`}
      >
        <Volume2 size={30} strokeWidth={2.6} aria-hidden />
      </button>
    </div>
  );
}

/** A busy place keeps its extra signs behind this one, so the row stays roomy. */
function MoreSigns({ place, x, y, size, busy, onOpen }: { place: IslandPlace; x: number; y: number; size: number; busy: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={busy}
      aria-label={`See everything in ${place.name}`}
      className="absolute rounded-full bg-kp-sun border-b-[6px] border-kp-sun-deep shadow-lg grid grid-cols-2 gap-1 p-3 text-kp-ink active:translate-y-1"
      style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }}
      data-testid={`v2-place-all-${place.subject.toLowerCase()}`}
    >
      {[0, 1, 2, 3].map((i) => {
        const item = place.items[(MAX_IN_ROW - 1 + i) % place.items.length];
        return <span key={i} className="rounded-full bg-kp-cream p-0.5 overflow-hidden" aria-hidden><Picture name={skillPicture(item.skillName, item.subject)} /></span>;
      })}
    </button>
  );
}

/**
 * An open starter sign for a place with nothing waiting: a picture of the place's
 * subject and a play sparkle, never a closed-looking door. Tapping it opens something
 * new there (the same action as the old gate); the speaker says "Let's start in <place>"
 * first, without opening it.
 */
function StarterSign({
  place, x, y, size, busy, opening, glow, onOpen, onHear,
}: {
  place: IslandPlace; x: number; y: number; size: number; busy: boolean; opening: boolean; glow: boolean;
  onOpen: () => void; onHear: () => void;
}) {
  const line = place.finishedToday ? `Find something new in ${place.name}.` : `Let's start in ${place.name}.`;
  return (
    <div
      className="absolute"
      style={{ left: x - size / 2, top: y - size / 2, width: size, height: size + SPEAKER - OVERLAP }}
    >
      <span className="absolute left-1/2 -translate-x-1/2 w-3 rounded-full bg-kp-bark" style={{ top: size - 8, height: SPEAKER }} aria-hidden />
      {(opening || glow) && (
        <span className="absolute -inset-3 rounded-full bg-kp-sun-light animate-kp-glow" style={{ height: size + 24 }} aria-hidden />
      )}
      <button
        type="button"
        onClick={onOpen}
        disabled={busy}
        aria-busy={opening}
        aria-label={line}
        className="relative block w-full rounded-full bg-kp-cream border-[6px] border-kp-sun-deep shadow-lg transition-transform active:translate-y-1"
        style={{ height: size, padding: size * 0.1 }}
        data-testid={`v2-area-more-${place.subject.toLowerCase()}`}
      >
        <Picture name={skillPicture(undefined, place.subject)} />
        <svg viewBox="-12 -12 24 24" className="absolute -top-2 -right-2" style={{ width: size * 0.34 }} aria-hidden>
          <circle r="11" fill={KP.leaf} stroke="white" strokeWidth="1.5" />
          <path d="M-3.5 -6 L6.5 0 L-3.5 6 Z" fill={KP.cream} />
        </svg>
      </button>
      <button
        type="button"
        onClick={onHear}
        aria-label={`Hear: ${line}`}
        className="absolute left-1/2 -translate-x-1/2 rounded-full bg-kp-ocean-deep text-white border-b-4 border-kp-ink/40 flex items-center justify-center shadow active:translate-y-0.5"
        style={{ top: size - OVERLAP, width: SPEAKER, height: SPEAKER }}
        data-testid={`v2-area-more-${place.subject.toLowerCase()}-speaker`}
      >
        <Volume2 size={30} strokeWidth={2.6} aria-hidden />
      </button>
    </div>
  );
}

/** At most three signs stand in a place. A busier place shows two and a "more" sign. */
const MAX_IN_ROW = 3;
const inRow = (count: number) => (count > MAX_IN_ROW ? MAX_IN_ROW - 1 : count);

/** Slots across a place for its signs, with one for Ari when he is here. */
function slotsFor(count: number, ariHere: boolean, width: number) {
  const row = Math.min(count, MAX_IN_ROW);
  const ariRoom = ariHere ? (row >= MAX_IN_ROW ? 76 : 96) : 0;
  const room = width - 8 - ariRoom;
  const gap = Math.min(116, room / Math.max(1, row));
  const total = ariRoom + gap * row;
  const start = width / 2 - total / 2;
  const signs = Array.from({ length: row }, (_, i) => start + ariRoom + gap * (i + 0.5));
  return {
    ari: ariHere ? start + ariRoom / 2 : null,
    signs,
    size: Math.max(68, Math.min(92, gap - 10)),
  };
}

export function IslandScene(props: IslandSceneProps) {
  const {
    quietHill, treasures, ariItemId, ariMood, invitation, homecoming, opening, highlight,
    onOpenItem, onHearItem, onOpenGate, onHearGate, onQuietHill,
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
  // The header and the bottom toolbar each reserve their own band of the screen. The
  // island fits (desktop) or scrolls (phone) in the space between them, so no sign is ever
  // hidden behind either. When a parent views as the child, the top band also holds the
  // parent bar, so the usable height shrinks exactly as the reserves grow.
  const insetTop = shape === "phone" ? props.insetTop ?? 0 : 0;
  const insetBottom = shape === "phone" ? props.insetBottom ?? 0 : 0;
  const availH = Math.max(1, size.height);
  const scale =
    shape === "phone" ? size.width / layout.width : Math.min(size.width / layout.width, availH / layout.height);
  const offsetX = (size.width - layout.width * scale) / 2;
  const offsetY = shape === "phone" ? 0 : (availH - layout.height * scale) / 2;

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
      ref.current?.scrollTo({ top: Math.max(0, box.y * scale - 20), behavior: calm ? "auto" : "smooth" });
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
  const signY = SIGN_Y * layout.placeScale - 14;
  const [allOpen, setAllOpen] = useState<PlaceSubject | null>(null);
  const allPlace = places.find((p) => p.subject === allOpen);
  const ariFoot = ariBox
    ? { x: ariBox.x + slotsFor(ariBox.place.items.length, true, ariBox.width).ari!, y: ariBox.y + signY + 70 }
    : ariOnHill
      ? { x: layout.quietHill.x - 4, y: layout.quietHill.y + QUIET_HILL_H + 4 }
      : layout.ariHome;

  /** Flowers grow beside what stands in a place, never under it. */
  const standingIn = (box: (typeof boxes)[number]) => {
    const ariHere = ariBox === box;
    const { ari, signs } = slotsFor(box.place.items.length, ariHere, box.width);
    const spots = box.place.items.length ? signs.map((x) => ({ x, radius: 36 })) : [{ x: box.width / 2, radius: 50 }];
    if (ari !== null) spots.push({ x: ari, radius: 44 });
    return spots.map(({ x, radius }) => ({ x: x / layout.placeScale, radius }));
  };

  const invited = boxes.find((b) => b.place.subject === invitation);
  const busy = opening !== null;

  return (
    <div
      ref={ref}
      style={{ top: insetTop, bottom: insetBottom, left: 0, right: 0 }}
      className={`absolute overflow-x-hidden ${shape === "phone" ? "overflow-y-auto overscroll-none" : "overflow-hidden"} bg-kp-sky-top`}
      data-testid="v2-island-scene"
      data-shape={shape}
    >
      <div className="relative" style={{ height: shape === "phone" ? layout.height * scale + (insetBottom ? 20 : 0) : "100%" }}>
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
                {place.items.length > MAX_IN_ROW && (
                  <MoreSigns place={place} x={signs[MAX_IN_ROW - 1]} y={signY} size={signSize} busy={busy} onOpen={() => { setAllOpen(place.subject); props.onSeeAll?.(); }} />
                )}
                {place.items.length > 0 ? (
                  place.items.slice(0, inRow(place.items.length)).map((item, i) => (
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
                  <StarterSign
                    place={place}
                    x={width / 2}
                    y={signY + 6}
                    size={signSize}
                    busy={busy}
                    opening={opening === place.subject}
                    glow={highlight === "gates"}
                    onOpen={() => onOpenGate(place.subject)}
                    onHear={() => onHearGate(place.subject)}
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
      {allPlace && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-kp-ink/45 p-3 animate-kp-fade"
          role="dialog"
          aria-modal="true"
          aria-label={allPlace.name}
          data-testid="v2-place-all-panel"
        >
          <div className="relative w-full max-w-2xl max-h-[94dvh] overflow-y-auto rounded-[44px] border-b-[10px] border-kp-sand-deep bg-kp-sand px-4 pb-7 pt-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3 pl-3">
              <h2 className="font-kp font-extrabold text-[28px] text-kp-ink">{allPlace.name}</h2>
              <KidButton label="Close" onClick={() => setAllOpen(null)} data-testid="v2-place-all-close">
                <X size={32} strokeWidth={3} aria-hidden />
              </KidButton>
            </div>
            <div className="flex flex-wrap justify-center gap-x-8 gap-y-6">
              {allPlace.items.map((item) => (
                <Sign
                  key={item.id}
                  flow
                  item={item}
                  x={0}
                  y={0}
                  size={96}
                  busy={busy}
                  opening={opening === item.id}
                  glow={false}
                  onOpen={() => {
                    setAllOpen(null);
                    onOpenItem(item.id);
                  }}
                  onHear={() => onHearItem(item)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
