/**
 * Phone island: every place, its signs and their speakers fit between the header and
 * the toolbar. Coordinates are real pixels, so fitting the island never shrinks a
 * control below 64px. Desktop and tablet continue to use IslandScene.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Volume2, X } from "lucide-react";
import { TREASURES } from "@shared/treasures";
import type { PlaceSubject } from "@shared/places";
import { KP } from "@/lib/kpColors";
import { KidButton } from "../primitives/KidButton";
import { AriCub } from "../primitives/AriCub";
import { Picture, skillPicture } from "../art/Pictures";
import { TreasureArt } from "../art/TreasureArt";
import { IslandGround } from "./Seascape";
import { PLACE_H, PLACE_W, PlaceArt, QuietHillArt } from "./placeArt";
import type { SceneLayout } from "./layout";
import type { IslandItem, IslandPlace, IslandSceneProps, QueueSection } from "./IslandScene";

const RINGS: Record<QueueSection, string> = {
  core: "border-kp-sun-deep",
  review: "border-kp-ocean-mid",
  apply: "border-kp-coral",
  stretch: "border-kp-berry-deep",
  devotional: "border-nl-faith",
};

type Group =
  | { type: "item"; item: IslandItem }
  | { type: "starter" }
  | { type: "more" };

interface Slot {
  group: Group;
  x: number;
  y: number;
  size: number;
  speaker: "below" | "right" | null;
}
interface Arrangement {
  slots: Slot[];
  width: number;
  height: number;
  size: number;
  cost: number;
}
interface Cell {
  place: IslandPlace;
  arr: Arrangement;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Very small phones with many choices: the place name sits beside the controls. */
  inlineLabel?: number;
}
interface Row {
  cells: Cell[];
  height: number;
}
interface Plan {
  rows: Row[];
  height: number;
  cost: number;
}

const MIN = 64;
const GAP = 4;

function groupsFor(place: IslandPlace, collapsed: boolean): Group[] {
  const n = place.items.length;
  if (n === 0) return [{ type: "starter" }];
  if (collapsed && n > 1) return [{ type: "item", item: place.items[0] }, { type: "more" }];
  if (n > 3) return [
    { type: "item", item: place.items[0] },
    { type: "item", item: place.items[1] },
    { type: "more" },
  ];
  return place.items.map((item) => ({ type: "item" as const, item }));
}

type Mode = "below" | "right" | "stacked";

function arrange(place: IslandPlace, width: number, target: number, mode: Mode, collapsed: boolean): Arrangement | null {
  const groups = groupsFor(place, collapsed);
  const room = width - 8;
  for (let s = target; s >= MIN; s -= 2) {
    const groupSize = (g: Group) => {
      if (g.type === "more") return { w: s, h: s };
      return mode === "below" ? { w: s, h: s + GAP + MIN } : { w: s + GAP + MIN, h: s };
    };
    const slots: Slot[] = [];
    let w = 0;
    let h = 0;
    if (mode === "stacked") {
      w = Math.max(...groups.map((g) => groupSize(g).w));
      for (const g of groups) {
        const d = groupSize(g);
        slots.push({ group: g, x: (w - d.w) / 2, y: h, size: s, speaker: g.type === "more" ? null : "right" });
        h += d.h + 6;
      }
      h -= 6;
    } else {
      const between = room < 220 ? 6 : 10;
      w = groups.reduce((sum, g) => sum + groupSize(g).w, 0) + between * (groups.length - 1);
      h = Math.max(...groups.map((g) => groupSize(g).h));
      let x = 0;
      for (const g of groups) {
        const d = groupSize(g);
        slots.push({
          group: g, x, y: g.type === "more" && mode !== "below" ? (h - d.h) / 2 : 0,
          size: s, speaker: g.type === "more" ? null : mode,
        });
        x += d.w + between;
      }
    }
    if (w <= room) {
      // Bigger pictures are better. The familiar speaker below the picture is preferred
      // when it fits, but a wider arrangement can use the same space for bigger pictures.
      const cost = (96 - s) * 1.2 + (mode === "below" ? 0 : mode === "right" ? 7 : 12);
      return { slots, width: w, height: h, size: s, cost };
    }
  }
  return null;
}

/** Last layout for a small phone where every place has several choices. Each place is
 * one row: its first picture, that picture's speaker, a button that opens all its choices,
 * and the place name beside them. Every choice remains reachable in the place's panel. */
function buildInlinePlan(places: ReadonlyArray<IslandPlace>, W: number, H: number) {
  const side = 10;
  const top = 8;
  const bottom = 8;
  const rowGap = 2;
  const beachMin = 66;
  const fullW = W - side * 2;
  const n = places.length;
  const available = H - top - bottom - beachMin - Math.max(0, n - 1) * rowGap;
  for (const target of [96, 88, 84, 80, 76, 72, 68, 64]) {
    if (n * (target + 4) > available) continue;
    const cells: Cell[] = [];
    for (const place of places) {
      const labelW = 112;
      const controlW = fullW - labelW - 8;
      const arr = arrange(place, controlW, target, "right", true);
      if (!arr) break;
      cells.push({ place, arr, x: side, y: 0, width: fullW, height: target + 4, inlineLabel: labelW });
    }
    if (cells.length !== n) continue;
    const rowsH = cells.reduce((sum, c) => sum + c.height, 0);
    const spare = Math.max(0, available - rowsH);
    const beach = beachMin + Math.min(spare * 0.35, 30);
    const add = n ? Math.max(0, available - rowsH - (beach - beachMin)) / n : 0;
    let y = top;
    for (const c of cells) {
      c.y = y;
      c.height += add;
      y += c.height + rowGap;
    }
    const beachY = y - (n ? rowGap : 0);
    return { cells, beachY, beach: H - bottom - beachY, totalH: H, labelH: 22, compact: true };
  }
  return null;
}

function buildPlan(places: ReadonlyArray<IslandPlace>, W: number, H: number) {
  const side = 12;
  const fullW = W - side * 2;
  const halfGap = 8;
  const halfW = (fullW - halfGap) / 2;

  const attempt = (collapsed: boolean) => {
    let best: Plan | null = null;
    let smallest: Plan | null = null;
    for (const target of [96, 92, 88, 84, 80, 76, 72, 68, 64]) {
      const compact = H < 480;
      const topPad = compact ? 6 : 8;
      const labelH = compact ? 22 : 26;
      const extra = topPad + 2 + labelH + 2;
      const rowGap = compact ? 2 : 4;
      const top = compact ? 12 : 18;
      const bottom = compact ? 12 : 18;
      const beachMin = compact ? 68 : 80;
      const available = H - top - bottom - beachMin;

      // Dynamic programming over the ordered places. Keep candidates by occupied height,
      // so a taller but nicer arrangement can still win when there is room for both.
      const memo = new Map<number, Plan[]>();
      const solve = (i: number): Plan[] => {
        if (i >= places.length) return [{ rows: [], height: 0, cost: 0 }];
        const cached = memo.get(i);
        if (cached) return cached;
        const out: Plan[] = [];
        for (const count of [1, 2]) {
          if (i + count > places.length) continue;
          const width = count === 1 ? fullW : halfW;
          // Pairing is for the simpler places; a busy or three-item place gets its own row.
          if (count === 2 && !collapsed && [places[i], places[i + 1]].some((p) => p.items.length > 2)) continue;
          const variants = (p: IslandPlace): Arrangement[] =>
            (["below", "right", "stacked"] as Mode[])
              .filter((m) => m !== "stacked" || (count === 2 && groupsFor(p, collapsed).length > 1))
              .map((m) => arrange(p, width, target, m, collapsed))
              .filter((a): a is Arrangement => a !== null);

          const first = variants(places[i]);
          const second: Array<Arrangement | null> = count === 2 ? variants(places[i + 1]) : [null];
          const rest = solve(i + count);
          for (const a of first) {
            for (const b of second) {
              const cells: Cell[] = [{ place: places[i], arr: a, x: side, y: 0, width, height: 0 }];
              if (b) cells.push({ place: places[i + 1], arr: b, x: side + halfW + halfGap, y: 0, width, height: 0 });
              const height = Math.max(...cells.map((c) => c.arr.height)) + extra;
              const cost = cells.reduce((sum, c) => sum + c.arr.cost, 0) + (count === 2 ? 5 + cells.reduce((n, c) => n + (c.place.items.length > 1 ? 24 : 0), 0) : 0);
              for (const r of rest) {
                const total = height + r.height + (r.rows.length ? rowGap : 0);
                if (total > available && target !== MIN) continue;
                out.push({ rows: [{ cells, height }, ...r.rows], height: total, cost: cost + r.cost });
              }
            }
          }
        }
        // Keep the lowest-cost plan in each small height band.
        const bands = new Map<number, Plan>();
        for (const p of out) {
          const key = Math.round(p.height / 8);
          const old = bands.get(key);
          if (!old || p.cost < old.cost) bands.set(key, p);
        }
        const result = Array.from(bands.values());
        memo.set(i, result);
        return result;
      };

      for (const p of solve(0)) {
        if (!smallest || p.height < smallest.height) smallest = p;
        if (p.height <= available && (!best || p.cost < best.cost)) best = p;
      }
      if (best && best.cost <= places.length * 8) break;
    }
    return { best, smallest };
  };

  let { best, smallest } = attempt(false);
  if (!best) {
    const fallback = attempt(true);
    best = fallback.best;
    if (!best) {
      const inline = buildInlinePlan(places, W, H);
      if (inline) return inline;
    }
    if (!smallest || (fallback.smallest && fallback.smallest.height < smallest.height)) smallest = fallback.smallest;
  }
  const plan = best ?? smallest ?? { rows: [], height: 0, cost: 0 };
  const compact = H < 480;
  const rowGap = compact ? 2 : 4;
  const top = compact ? 12 : 18;
  const bottom = compact ? 12 : 18;
  const beachMin = compact ? 68 : 80;
  const labelH = compact ? 22 : 26;
  const gaps = Math.max(0, plan.rows.length - 1) * rowGap;
  const rowsH = plan.rows.reduce((sum, r) => sum + r.height, 0);
  const spare = Math.max(0, H - top - bottom - beachMin - rowsH - gaps);
  const beach = beachMin + Math.min(spare * 0.4, compact ? 24 : 44);
  const remaining = H - top - bottom - beach - rowsH - gaps;
  const add = plan.rows.length ? Math.max(0, remaining) / plan.rows.length : 0;
  const totalH = Math.max(H, top + rowsH + gaps + beach + bottom);

  let y = top;
  const cells: Cell[] = [];
  for (const row of plan.rows) {
    const height = row.height + add;
    for (const c of row.cells) cells.push({ ...c, y, height });
    y += height + rowGap;
  }
  const beachY = y - (plan.rows.length ? rowGap : 0);
  return { cells, beachY, beach, totalH, labelH, compact };
}

function PhoneSign({
  slot, place, x, y, busy, opening, glow, onOpen, onHear, flow = false,
}: {
  slot: Slot; place: IslandPlace; x: number; y: number; busy: boolean; opening: boolean; glow: boolean;
  onOpen: () => void; onHear: () => void; flow?: boolean;
}) {
  const { group: g, size } = slot;
  const key = place.subject.toLowerCase();
  if (g.type === "more") {
    return (
      <button
        type="button"
        onClick={onOpen}
        disabled={busy}
        aria-label={`See everything in ${place.name}`}
        className="absolute rounded-full bg-kp-sun border-b-[6px] border-kp-sun-deep shadow-lg grid grid-cols-2 gap-1 p-3 text-kp-ink active:translate-y-1"
        style={{ left: x, top: y, width: size, height: size }}
        data-testid={`v2-place-all-${key}`}
      >
        {[0, 1, 2, 3].map((i) => {
          const item = place.items[(2 + i) % place.items.length];
          return <span key={i} className="rounded-full bg-kp-cream p-0.5 overflow-hidden" aria-hidden><Picture name={skillPicture(item.skillName, item.subject)} /></span>;
        })}
      </button>
    );
  }
  const item = g.type === "item" ? g.item : null;
  const starterLine = place.finishedToday ? `Find something new in ${place.name}.` : `Let's start in ${place.name}.`;
  const id = item ? `v2-queue-card-${item.section}` : `v2-area-more-${key}`;
  const right = slot.speaker === "right";
  return (
    <div
      className={flow ? "relative shrink-0" : "absolute"}
      style={{
        ...(flow ? {} : { left: x, top: y }),
        width: right ? size + GAP + MIN : size,
        height: right ? size : size + GAP + MIN,
      }}
    >
      {(opening || glow) && (
        <span className="absolute rounded-full bg-kp-sun-light animate-kp-glow pointer-events-none" style={{ left: -5, top: -5, width: size + 10, height: size + 10 }} aria-hidden />
      )}
      <button
        type="button"
        onClick={onOpen}
        disabled={busy}
        aria-busy={opening}
        aria-label={item ? undefined : starterLine}
        className={`relative block rounded-full bg-kp-cream border-[5px] shadow-lg transition-transform active:translate-y-1 ${item ? RINGS[item.section] : "border-kp-sun-deep"}`}
        style={{ width: size, height: size, padding: size * 0.1 }}
        data-testid={id}
        data-item-id={item?.id}
      >
        <Picture name={item ? skillPicture(item.skillName, item.subject) : skillPicture(undefined, place.subject)} />
        {item && <span className="sr-only">{item.title}</span>}
        {!item && (
          <svg viewBox="-12 -12 24 24" className="absolute -top-1 -right-1" style={{ width: size * 0.3 }} aria-hidden>
            <circle r="11" fill={KP.leaf} stroke={KP.white} strokeWidth="3" />
            <path d="M-3.5 -6 L6.5 0 L-3.5 6 Z" fill={KP.white} />
          </svg>
        )}
        {item?.section === "stretch" && (
          <svg viewBox="-12 -12 24 24" className="absolute -top-1 -right-1" style={{ width: size * 0.3 }} aria-hidden>
            <circle r="11" fill={KP.berry} />
            <path d="M0 -8 Q1.4 -1.4 8 0 Q1.4 1.4 0 8 Q-1.4 1.4 -8 0 Q-1.4 -1.4 0 -8Z" fill={KP.white} />
          </svg>
        )}
      </button>
      <button
        type="button"
        onClick={onHear}
        aria-label={`Hear: ${item ? item.title : starterLine}`}
        className="absolute rounded-full bg-kp-ocean-deep text-white border-b-4 border-kp-ink/40 flex items-center justify-center shadow active:translate-y-0.5"
        style={{
          left: right ? size + GAP : (size - MIN) / 2,
          top: right ? (size - MIN) / 2 : size + GAP,
          width: MIN, height: MIN,
        }}
        data-testid={`${id}-speaker`}
      >
        <Volume2 size={30} strokeWidth={2.6} aria-hidden />
      </button>
    </div>
  );
}

export function PhoneIslandScene(props: IslandSceneProps & { onDesktopWidth?: () => void }) {
  const {
    quietHill, treasures, ariItemId, ariMood, invitation, homecoming, opening, highlight,
    onOpenItem, onHearItem, onOpenGate, onHearGate, onQuietHill,
  } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [bars, setBars] = useState({ top: props.insetTop ?? 0, bottom: props.insetBottom ?? 0 });
  const [size, setSize] = useState({ width: window.innerWidth, height: Math.max(1, window.innerHeight - bars.top - bars.bottom) });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const parent = el.parentElement;
    const header = props.insetTop !== undefined ? parent?.querySelector<HTMLElement>(":scope > header") : null;
    const footer = props.insetBottom !== undefined ? parent?.querySelector<HTMLElement>(":scope > footer") : null;
    const measure = () => {
      const top = header ? header.offsetTop + header.offsetHeight : props.insetTop ?? 0;
      const bottom = footer && parent ? parent.clientHeight - footer.offsetTop : props.insetBottom ?? 0;
      setBars((old) => old.top === top && old.bottom === bottom ? old : { top, bottom });
      const width = el.clientWidth;
      const height = el.clientHeight;
      setSize((old) => old.width === width && old.height === height ? old : { width, height });
      if (width >= 600) props.onDesktopWidth?.();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (parent) observer.observe(parent);
    if (header) observer.observe(header);
    if (footer) observer.observe(footer);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.insetTop, props.insetBottom]);

  const places = useMemo(
    () => [...props.places].sort((a, b) => Number(b.items.length > 0) - Number(a.items.length > 0)),
    [props.places],
  );
  const W = size.width;
  const plan = useMemo(() => buildPlan(places, W, size.height), [places, W, size.height]);
  const H = plan.totalH;
  const [allOpen, setAllOpen] = useState<PlaceSubject | null>(null);
  const allPlace = places.find((p) => p.subject === allOpen);
  const busy = opening !== null;

  const contentY = (c: Cell) => c.inlineLabel
    ? (c.height - c.arr.height) / 2
    : Math.max(5, (c.height - plan.labelH - 4 - c.arr.height) / 2 + 2);

  // Ari stands beside the first choice when there is room for him without moving
  // any control. Otherwise he stands on the beach beside Quiet Hill.
  const firstCell = places.find((p) => p.items.some((i) => i.id === ariItemId));
  const ariCell = firstCell ? plan.cells.find((c) => c.place.subject === firstCell.subject) : undefined;
  let ari: { x: number; y: number; size: number } | null = null;
  if (ariCell && !ariCell.inlineLabel) {
    const leftRoom = (ariCell.width - ariCell.arr.width) / 2;
    const a = Math.min(96, ariCell.arr.height, leftRoom - 8);
    if (a >= 72) {
      ari = {
        x: ariCell.x + leftRoom - a - 2,
        y: ariCell.y + contentY(ariCell) + Math.max(0, (ariCell.arr.height - a) / 2),
        size: a,
      };
    }
  }
  const shiftX = (c: Cell) => c.inlineLabel
    ? 6 + Math.max(0, (c.width - c.inlineLabel - 14 - c.arr.width) / 2)
    : (c.width - c.arr.width) / 2;

  const beachH = Math.max(64, plan.beach);
  const hillScale = Math.min(beachH / 136, 1, (W * 0.48) / 180);
  const hillW = Math.max(64, 180 * hillScale);
  const hillH = Math.max(64, 130 * hillScale);
  const hill = { x: quietHill ? W * 0.25 - hillW / 2 : W / 2, y: plan.beachY + Math.max(0, (beachH - hillH) / 2) };

  if (!ari) {
    const a = Math.min(100, beachH);
    const cx = quietHill ? W * 0.68 : W / 2;
    ari = { x: cx - a / 2, y: plan.beachY + beachH - a, size: a };
  }

  const earned = treasures.flatMap((t) => (TREASURES.some((x) => x.id === t.id) ? [t] : []));
  const treasureSize = Math.min(46, Math.max(28, beachH * 0.55));
  // Decorative treasures stand along the beach, in spots that Ari and Quiet Hill leave free.
  const treasureSpots: Array<{ id: string; sparkles: number; x: number; y: number; size: number }> = [];
  {
    const blocked: Array<[number, number]> = [];
    if (quietHill) blocked.push([hill.x - 4, hill.x + hillW + 4]);
    const ariOnBeach = ari.y + ari.size / 2 >= plan.beachY;
    if (ariOnBeach) blocked.push([ari.x - 2, ari.x + ari.size + 2]);
    let index = 0;
    const perRow = Math.max(1, Math.floor((W - 48) / treasureSize));
    // When many treasures are placed, draw them a little smaller so all remain visible.
    const rows = earned.length > perRow ? 2 : 1;
    const ts = Math.min(treasureSize, beachH / rows);
    const candidates: Array<{ x: number; y: number }> = [];
    for (let r = 0; r < rows; r++) {
      const cols = Math.max(1, Math.floor((W - 48) / ts));
      for (let c = 0; c < cols; c++) {
        const x = 24 + c * ((W - 48 - ts) / Math.max(1, cols - 1));
        if (blocked.some(([l, rr]) => x < rr && x + ts > l)) continue;
        candidates.push({ x, y: plan.beachY + r * (beachH / rows) + (beachH / rows - ts) });
      }
    }
    // If the beach cannot hold every treasure, tuck the rest around the edges of places.
    for (const c of plan.cells) {
      candidates.push({ x: c.x + c.width - ts * 0.65 - 2, y: c.y + 2 });
      candidates.push({ x: c.x + 2, y: c.y + 2 });
    }
    for (const t of earned) {
      const spot = candidates[index++];
      if (spot) {
        treasureSpots.push({ ...t, x: spot.x, y: spot.y, size: ts });
      }
    }
  }

  const layout: SceneLayout = {
    shape: "phone",
    width: W,
    height: H,
    horizon: 12,
    island: { cx: W / 2, cy: H / 2 + 2, rx: W / 2 - 14, ry: H / 2 - 20 },
    placeScale: 0.45,
    places: plan.cells.map((c) => ({ x: c.x, y: c.y })),
    quietHill: hill,
    ariHome: { x: ari.x + ari.size / 2, y: ari.y + ari.size },
    plaza: { x: W / 2, y: H / 2 },
    treasures: [],
  };
  const invited = plan.cells.find((c) => c.place.subject === invitation);

  return (
    <div
      ref={ref}
      style={{ top: bars.top, bottom: bars.bottom, left: 0, right: 0 }}
      className={`absolute overflow-x-hidden ${plan.totalH > size.height + 1 ? "overflow-y-auto overscroll-none" : "overflow-hidden"} bg-kp-sky-top`}
      data-testid="v2-island-scene"
      data-shape="phone"
    >
      <div className="relative" style={{ width: W, height: H }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="absolute left-0 top-0" aria-hidden focusable="false">
          <IslandGround layout={layout} taken={[]} />
          {quietHill && (
            <g transform={`translate(${hill.x} ${hill.y}) scale(${hillW / 180} ${hillH / 130})`}><QuietHillArt /></g>
          )}
          {plan.cells.map((c) => (
            <g key={c.place.subject} transform={`translate(${c.x} ${c.y}) scale(${c.width / PLACE_W} ${c.height / PLACE_H})`}>
              <PlaceArt
                subject={c.place.subject}
                growth={c.place.growth}
                standing={c.arr.slots.map((s) => ({ x: ((shiftX(c) + s.x + s.size / 2) / c.width) * PLACE_W, radius: 40 }))}
                newFlower={homecoming?.subject === c.place.subject && homecoming.newFlower}
                grownSkillIds={homecoming?.subject === c.place.subject ? homecoming.grownSkillIds : undefined}
              />
            </g>
          ))}
        </svg>

        {treasureSpots.map((t) => (
          <div
            key={t.id}
            className="absolute pointer-events-none animate-kp-pop"
            style={{ left: t.x, top: t.y, width: t.size, height: t.size }}
            data-testid={`v2-placed-treasure-${t.id}`}
          >
            <TreasureArt id={t.id} sparkles={Math.min(t.sparkles, 1)} />
          </div>
        ))}

        {quietHill && (
          <button
            type="button"
            onClick={onQuietHill}
            disabled={busy}
            aria-label="Quiet Hill"
            className="absolute rounded-[40px]"
            style={{ left: hill.x, top: hill.y, width: hillW, height: hillH }}
            data-testid={quietHill.item ? "v2-queue-card-devotional" : "v2-quiet-hill"}
          >
            <span className="absolute left-1/2 -translate-x-1/2 bottom-0 whitespace-nowrap rounded-2xl bg-kp-bark-light px-3 font-kp font-extrabold text-[20px] leading-[24px] text-kp-ink shadow">
              Quiet Hill
            </span>
          </button>
        )}

        {plan.cells.map((c) => {
          const { place } = c;
          const key = place.subject.toLowerCase();
          const open = () => (place.items[0] ? onOpenItem(place.items[0].id) : onOpenGate(place.subject));
          const font = Math.min(24, Math.max(16, Math.floor((c.width - 24) / (place.name.length * 0.55))));
          return (
            <div key={place.subject} className="absolute" style={{ left: c.x, top: c.y, width: c.width, height: c.height }} data-testid={`v2-place-${key}`}>
              <button
                type="button"
                onClick={open}
                disabled={busy}
                aria-label={place.name}
                className="absolute inset-0 rounded-[40px]"
                data-testid={`v2-area-${key}`}
              >
                {c.inlineLabel ? (
                  <span
                    className="absolute right-0 top-1/2 -translate-y-1/2 rounded-2xl bg-kp-bark-light px-1.5 py-0.5 text-center font-kp font-extrabold text-kp-ink shadow-md"
                    style={{ width: c.inlineLabel, fontSize: 20, lineHeight: "23px" }}
                  >
                    {place.name}
                  </span>
                ) : (
                <span
                  className="absolute left-1/2 -translate-x-1/2 bottom-1 whitespace-nowrap rounded-2xl bg-kp-bark-light px-2.5 font-kp font-extrabold text-kp-ink shadow-md"
                  style={{ fontSize: font, lineHeight: `${plan.labelH}px` }}
                >
                  {place.name}
                </span>
                )}
              </button>
              {c.arr.slots.map((slot, i) => {
                const g = slot.group;
                return (
                  <PhoneSign
                    key={g.type === "item" ? g.item.id : `${g.type}-${i}`}
                    slot={slot}
                    place={place}
                    x={shiftX(c) + slot.x}
                    y={contentY(c) + slot.y}
                    busy={busy}
                    opening={g.type === "item" ? opening === g.item.id : g.type === "starter" && opening === place.subject}
                    glow={g.type === "item" ? highlight === "signs" : g.type === "starter" && highlight === "gates"}
                    onOpen={() => g.type === "item" ? onOpenItem(g.item.id) : g.type === "more" ? (() => {
                      setAllOpen(place.subject);
                      props.onSeeAll?.();
                    })() : onOpenGate(place.subject)}
                    onHear={() => g.type === "item" ? onHearItem(g.item) : onHearGate(place.subject)}
                  />
                );
              })}
            </div>
          );
        })}

        <div
          className="absolute pointer-events-none"
          style={{ left: ari.x, top: ari.y, width: ari.size, height: ari.size }}
          data-testid="v2-island-ari"
        >
          <AriCub className="w-full h-full kp-sticker" mood={ariMood} />
        </div>

        {invited && (
          <div
            className="absolute w-12 h-10 pointer-events-none animate-kp-fly"
            style={{
              left: Math.min(W - 52, invited.x + invited.width - 52),
              top: invited.y,
              ["--kp-fx" as string]: "0px",
              ["--kp-fy" as string]: "0px",
            }}
            data-testid={`v2-invitation-${invited.place.subject.toLowerCase()}`}
          >
            <div className="w-full h-full animate-kp-bob">
              <svg viewBox="0 0 60 60" className="w-full h-full" aria-hidden>
                <path d="M30 30C4 0 0 36 25 36C2 48 22 62 30 36C38 62 58 48 35 36C60 36 56 0 30 30Z" fill={KP.coral} stroke={KP.white} strokeWidth="2" />
              </svg>
            </div>
          </div>
        )}
      </div>

      {allPlace && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-kp-ink/45 p-3 animate-kp-fade"
          role="dialog"
          aria-modal="true"
          aria-label={allPlace.name}
          data-testid="v2-place-all-panel"
        >
          <div className="relative w-full max-w-full max-h-[94dvh] overflow-y-auto rounded-[44px] border-b-[10px] border-kp-sand-deep bg-kp-sand px-4 pb-7 pt-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3 pl-3">
              <h2 className="font-kp font-extrabold text-[28px] text-kp-ink">{allPlace.name}</h2>
              <KidButton label="Close" onClick={() => setAllOpen(null)} data-testid="v2-place-all-close">
                <X size={32} strokeWidth={3} aria-hidden />
              </KidButton>
            </div>
            <div className="flex flex-wrap justify-center gap-x-8 gap-y-6">
              {allPlace.items.map((item) => (
                <PhoneSign
                  key={item.id}
                  flow
                  slot={{ group: { type: "item", item }, x: 0, y: 0, size: 96, speaker: "below" }}
                  place={allPlace}
                  x={0}
                  y={0}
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
