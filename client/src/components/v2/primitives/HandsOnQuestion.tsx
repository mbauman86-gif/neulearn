/**
 * HandsOnQuestion: drag-and-drop lesson questions for pre-readers.
 *
 *  - Basket: drag apples (or stars, ducks...) into Ari's basket, then tap the big Done button.
 *  - Sort: drag each picture into one of the baskets (colors, shapes, beginning sounds).
 *  - Match: Ari says a word; drag the picture that matches into the listening basket.
 *
 * Pointer events drive the drag, so a finger on a tablet and a mouse both work. Drop zones
 * are forgiving: a drop near a basket still lands in it. Tapping also works: tap an item,
 * then tap a basket. A drop outside any basket floats the item back with no penalty.
 *
 * A miss is kind: "Good try" and a spoken hint, and the child keeps going. After three
 * misses the right answer is shown and done together, which is not saved as an answer.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, Volume2 } from "lucide-react";
import type { HandsOnActivity, HandsOnItem } from "@shared/handsOn";
import { handsOnAnswerMatches, handsOnCorrectAnswer, handsOnDisplayPrompt, handsOnHint, handsOnSpokenPrompt } from "@shared/handsOn";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import { GOOD_TRY, LETS_DO_IT_TOGETHER, RIGHT_AFTER_RETRY, RIGHT_ANSWER, DID_IT_TOGETHER } from "@/lib/childCopy";
import { KP } from "@/lib/kpColors";
import { Picture } from "../art/Pictures";
import { KidButton } from "./KidButton";

const DONE_LABEL = "Done. When you are finished, tap the green check mark.";
const MISSES_BEFORE_TOGETHER = 3;
const DROP_MARGIN = 36;
const TRAY = "tray";

const COLOR: Record<string, string> = {
  red: KP.coral, blue: KP.ocean, green: KP.leaf, yellow: KP.sun, purple: KP.berry, orange: "#FFA24D",
};

export interface HandsOnQuestionProps {
  readonly question: { questionId: string; prompt: string; hint?: string; activity: HandsOnActivity };
  readonly lead?: string;
  readonly onSubmit: (answer: string, isCorrect: boolean) => void;
  readonly onTogether: () => void;
  readonly missed: ReadonlyArray<string>;
  readonly paused?: boolean;
}

function Shape({ shape, color, className = "w-full h-full" }: { shape?: string; color?: string; className?: string }) {
  const fill = COLOR[color ?? "yellow"] ?? KP.sun;
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false">
      {shape === "square" && <rect x="14" y="14" width="72" height="72" rx="10" fill={fill} stroke={KP.ink} strokeWidth="4" />}
      {shape === "triangle" && <path d="M50 10 L92 86 L8 86Z" fill={fill} stroke={KP.ink} strokeWidth="4" strokeLinejoin="round" />}
      {shape === "star" && <path d="M50 6 L62 38 L96 38 L68 58 L79 92 L50 72 L21 92 L32 58 L4 38 L38 38Z" fill={fill} stroke={KP.ink} strokeWidth="4" strokeLinejoin="round" />}
      {(shape === "circle" || !shape) && <circle cx="50" cy="50" r="40" fill={fill} stroke={KP.ink} strokeWidth="4" />}
    </svg>
  );
}

function ItemArt({ item, object }: { item?: HandsOnItem; object?: string }) {
  if (item?.picture === "shape") return <Shape shape={item.shape} color={item.color} />;
  return <Picture name={item?.picture ?? object ?? "apple"} className="w-full h-full" />;
}

function BasketArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 90" className={className} aria-hidden focusable="false">
      <path d="M22 34 Q60 -6 98 34" stroke={KP["bark-deep"]} strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M8 34 H112 L100 84 H20Z" fill={KP["bark-light"]} stroke={KP["bark-deep"]} strokeWidth="4" strokeLinejoin="round" />
      <path d="M14 50 H106 M17 66 H103" stroke={KP["bark-deep"]} strokeWidth="3" opacity="0.6" />
      <path d="M34 36 L30 82 M60 36 V82 M86 36 L90 82" stroke={KP["bark-deep"]} strokeWidth="3" opacity="0.6" />
    </svg>
  );
}

const oneOf = (lines: ReadonlyArray<string>) => lines[Math.floor(Math.random() * lines.length)];

export function ClassicHandsOnQuestion({ question, lead, onSubmit, onTogether, missed, paused = false }: HandsOnQuestionProps) {
  const activity = question.activity;
  const spokenPrompt = handsOnSpokenPrompt(activity, question.prompt);
  const displayPrompt = handsOnDisplayPrompt(activity, question.prompt);
  const { speak, speakSequence, stop } = useNarration();
  const spokenFor = useRef<string | null>(null);

  // Where each item is: TRAY or a basket id. Basket items are "b0".."bN".
  const items: HandsOnItem[] =
    activity.kind === "basket"
      ? Array.from({ length: activity.available }, (_, i) => ({ id: "b" + i, picture: activity.object, label: activity.object }))
      : "items" in activity
        ? activity.items
        : [];
  const basketIds = activity.kind === "sort" ? activity.groups.map((g) => g.id) : ["basket"];

  const [place, setPlace] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState<"right" | "together" | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const dragStart = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const zones = useRef<Map<string, HTMLElement>>(new Map());
  const misses = missed.length;
  const together = done === null && misses >= MISSES_BEFORE_TOGETHER;

  useEffect(() => {
    setPlace({});
    setSelected(null);
    setDone(null);
  }, [question.questionId]);

  useEffect(() => {
    if (paused || spokenFor.current === question.questionId) return;
    const t = window.setTimeout(() => {
      spokenFor.current = question.questionId;
      void speakSequence([...(lead ? [lead] : []), spokenPrompt, ...(!together && activity.kind !== "match" ? [DONE_LABEL] : []), ...(together ? [LETS_DO_IT_TOGETHER] : [])]);
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.questionId, paused]);

  const where = (id: string) => place[id] ?? TRAY;

  function zoneAt(x: number, y: number): string | null {
    let best: { id: string; d: number } | null = null;
    for (const [id, el] of Array.from(zones.current)) {
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d <= DROP_MARGIN && (!best || d < best.d)) best = { id, d };
    }
    return best?.id ?? null;
  }

  function put(id: string, zone: string) {
    if (done) return;
    playSound.pop();
    setSelected(null);
    if (activity.kind === "match") {
      if (zone === TRAY) {
        setPlace((p) => ({ ...p, [id]: TRAY }));
        return;
      }
      // Match: dropping a picture in the listening basket is the answer.
      const next: Record<string, string> = {};
      for (const it of items) next[it.id] = it.id === id ? zone : TRAY;
      setPlace(next);
      judge(id);
      return;
    }
    setPlace((p) => {
      const next = { ...p };
      if (activity.kind === "basket" && zone !== TRAY) {
        // Any apple can go in; keep the ones already in.
      }
      next[id] = zone;
      return next;
    });
    const item = items.find((i) => i.id === id);
    if (zone !== TRAY && item) speak(item.label);
  }

  function answerCode(p: Record<string, string>): string {
    if (activity.kind === "basket") return String(items.filter((it) => (p[it.id] ?? TRAY) !== TRAY).length);
    if (activity.kind === "match") return items.find((it) => (p[it.id] ?? TRAY) !== TRAY)?.id ?? "";
    return items
      .filter((it) => (p[it.id] ?? TRAY) !== TRAY)
      .map((it) => it.id + ":" + p[it.id])
      .sort()
      .join(",");
  }

  function judge(code: string) {
    stop();
    if (together) {
      setDone("together");
      playSound.right();
      speak(DID_IT_TOGETHER);
      onTogether();
      return;
    }
    const right = handsOnAnswerMatches(activity, code);
    if (right) {
      setDone("right");
      playSound.right();
      speak(misses > 0 ? RIGHT_AFTER_RETRY : oneOf(RIGHT_ANSWER));
      onSubmit(code, true);
      return;
    }
    playSound.tryAgain();
    const lines = [oneOf(GOOD_TRY), handsOnHint(activity, question.hint) ?? ""];
    if (misses + 1 >= MISSES_BEFORE_TOGETHER) lines.push(LETS_DO_IT_TOGETHER);
    void speakSequence(lines);
    onSubmit(code, false);
    if (activity.kind === "match") {
      window.setTimeout(() => setPlace({}), 700);
    }
  }

  // Track the drag on the window too, so a release over the basket always counts,
  // even when the browser does not keep pointer capture on the item.
  const moveRef = useRef(onPointerMove);
  const upRef = useRef(onPointerUp);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (dragStart.current) moveRef.current(e as unknown as ReactPointerEvent);
    };
    const up = (e: PointerEvent) => {
      if (dragStart.current) upRef.current(e as unknown as ReactPointerEvent);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  function onPointerDown(e: ReactPointerEvent, id: string) {
    if (done || together) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragStart.current = { id, x: e.clientX, y: e.clientY, moved: false };
  }
  function onPointerMove(e: ReactPointerEvent) {
    const s = dragStart.current;
    if (!s) return;
    if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 8) return;
    s.moved = true;
    setDrag({ id: s.id, x: e.clientX, y: e.clientY });
    setHover(zoneAt(e.clientX, e.clientY));
  }
  function onPointerUp(e: ReactPointerEvent) {
    const s = dragStart.current;
    dragStart.current = null;
    setDrag(null);
    setHover(null);
    if (!s) return;
    if (!s.moved) {
      // A tap selects the item, or puts it back if it was selected.
      setSelected((cur) => (cur === s.id ? null : s.id));
      const item = items.find((i) => i.id === s.id);
      if (item) speak(item.label);
      return;
    }
    const zone = zoneAt(e.clientX, e.clientY);
    if (zone) put(s.id, zone);
    else playSound.pop();
  }

  function tapZone(zone: string) {
    if (done) return;
    if (together) {
      showTogether();
      return;
    }
    if (selected) {
      put(selected, zone);
      return;
    }
    if (zone === TRAY) return;
    if (activity.kind === "sort") {
      const g = activity.groups.find((x) => x.id === zone);
      if (g) speak(g.label);
    } else speak(activity.kind === "match" ? "The listening basket" : "Ari's basket");
  }

  function showTogether() {
    // Show the right answer, then move on without saving a correct answer.
    const right: Record<string, string> = {};
    if (activity.kind === "basket") {
      items.forEach((it, i) => (right[it.id] = i < activity.target ? "basket" : TRAY));
    } else if (activity.kind === "match") {
      items.forEach((it) => (right[it.id] = it.id === activity.answerId ? "basket" : TRAY));
    } else {
      items.forEach((it) => (right[it.id] = it.group ?? TRAY));
    }
    setPlace(right);
    setDone("together");
    playSound.right();
    speak(DID_IT_TOGETHER);
    onTogether();
  }

  const inBasket = items.filter((it) => where(it.id) !== TRAY).length;
  const trayItems = items.filter((it) => where(it.id) === TRAY && drag?.id !== it.id);
  const locked = done !== null;

  const zoneRef = (id: string) => (el: HTMLElement | null) => {
    if (el) zones.current.set(id, el);
    else zones.current.delete(id);
  };

  const renderItem = (it: HandsOnItem, small = false) => (
    <button
      key={it.id}
      type="button"
      disabled={locked}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => onPointerDown(e, it.id)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        dragStart.current = null;
        setDrag(null);
        setHover(null);
      }}
      aria-label={it.label}
      data-testid={"hands-item-" + it.id}
      data-place={where(it.id)}
      className={
        "relative touch-none select-none rounded-[22px] border-b-[6px] border-kp-sand-deep bg-kp-cream shadow-md flex items-center justify-center transition-transform " +
        (small ? "h-[64px] w-[64px] p-1 " : "h-[72px] w-[72px] sm:h-[96px] sm:w-[96px] p-2 ") +
        (selected === it.id ? "ring-8 ring-kp-sun -translate-y-1 " : "")
      }
      style={{ touchAction: "none" }}
    >
      <ItemArt item={activity.kind === "basket" ? undefined : it} object={activity.kind === "basket" ? activity.object : undefined} />
    </button>
  );

  const renderBasket = (id: string) => {
    const group = activity.kind === "sort" ? activity.groups.find((g) => g.id === id) : undefined;
    const inside = items.filter((it) => where(it.id) === id);
    const label = group ? group.label : activity.kind === "match" ? "The listening basket" : "Ari's basket";
    return (
      <div key={id} className="flex flex-1 flex-col items-center gap-2 min-w-[140px]">
        <div
          ref={zoneRef(id)}
          role="button"
          tabIndex={0}
          aria-label={label}
          onClick={() => tapZone(id)}
          data-testid={"hands-basket-" + id}
          data-count={inside.length}
          className={
            "relative flex w-full min-h-[120px] sm:min-h-[150px] flex-col items-center justify-end rounded-[32px] border-[5px] border-dashed px-2 pb-2 pt-3 transition-colors " +
            (hover === id ? "border-kp-leaf-deep bg-kp-leaf-light " : selected ? "border-kp-sun-deep bg-kp-sun-light " : "border-kp-bark bg-kp-cream/70 ")
          }
        >
          <div className="flex flex-wrap items-center justify-center gap-1.5 pb-1">
            {inside.map((it) => renderItem(it, true))}
          </div>
          <div className="relative flex items-center justify-center">
            <BasketArt className="h-[70px] w-[110px]" />
            {group && (
              <span className="absolute bottom-1 flex h-[44px] w-[44px] items-center justify-center">
                {group.show.kind === "color" && <span className="h-10 w-10 rounded-full border-4 border-kp-ink" style={{ background: COLOR[group.show.color] }} />}
                {group.show.kind === "shape" && <Shape shape={group.show.shape} color="cream" className="h-11 w-11" />}
                {group.show.kind === "letter" && <span className="font-kp-learn text-[40px] font-bold text-kp-ink leading-none">{group.show.letter}</span>}
              </span>
            )}
            {activity.kind === "basket" && inside.length > 0 && (
              <span className="absolute bottom-1 font-kp-learn text-[36px] font-bold text-kp-ink" data-testid="hands-basket-count">{inside.length}</span>
            )}
            {activity.kind === "match" && <Volume2 className="absolute bottom-2 text-kp-ink" size={36} strokeWidth={2.6} aria-hidden />}
          </div>
        </div>
        <KidButton label={"Hear: " + label} tone="speaker" onClick={() => (group ? speak(group.label) : speak(activity.kind === "match" ? spokenPrompt : "Ari's basket"))}>
          <Volume2 size={28} strokeWidth={2.6} aria-hidden />
        </KidButton>
      </div>
    );
  };

  moveRef.current = onPointerMove;
  upRef.current = onPointerUp;
  const dragged = drag ? items.find((i) => i.id === drag.id) : null;

  return (
    <div className="flex w-full flex-col items-center gap-3 sm:gap-4" data-testid="v2-hands-on" data-kind={activity.kind} data-misses={misses}>
      <div className="flex max-w-3xl items-center gap-4 rounded-[36px] bg-kp-cream py-3 pl-3 pr-6 shadow-md">
        <KidButton label="Hear the question again" tone="speaker" onClick={() => speak(spokenPrompt, "replay")} data-testid="v2-assessment-prompt-replay">
          <Volume2 size={32} strokeWidth={2.6} aria-hidden />
        </KidButton>
        <p className="font-kp-learn text-[22px] sm:text-[32px] font-bold leading-tight text-kp-ink" data-testid="hands-prompt">{displayPrompt}</p>
      </div>

      <div
        ref={zoneRef(TRAY)}
        onClick={() => selected && tapZone(TRAY)}
        className="flex min-h-[88px] sm:min-h-[112px] w-full max-w-3xl flex-wrap items-center justify-center gap-3 rounded-[32px] bg-kp-sand/60 p-3"
        data-testid="hands-tray"
      >
        {trayItems.map((it) => renderItem(it))}
      </div>

      <div className="flex w-full max-w-3xl flex-wrap items-stretch justify-center gap-4">
        {basketIds.map(renderBasket)}
      </div>

      {together ? (
        <button
          type="button"
          onClick={showTogether}
          data-testid="hands-together"
          className="flex min-h-[80px] items-center gap-3 rounded-[32px] bg-kp-sun px-8 font-kp text-[26px] font-extrabold text-kp-ink shadow-md ring-8 ring-kp-sun-light animate-kp-glow"
        >
          Let's do this one together
        </button>
      ) : activity.kind !== "match" ? (
        <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          disabled={locked}
          onClick={() => judge(answerCode(place))}
          data-testid="hands-done"
          aria-label="Done. Check my answer"
          className="flex h-[72px] w-[112px] sm:h-[88px] sm:w-[120px] items-center justify-center rounded-full bg-kp-leaf-deep text-white shadow-md transition-transform active:translate-y-1 disabled:opacity-60"
        >
          {done === "right" ? <Check size={52} strokeWidth={3.5} aria-hidden /> : <Check size={52} strokeWidth={3.5} aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => speak(DONE_LABEL, "replay")}
          data-testid="hands-done-speaker"
          aria-label="Hear what the Done button does"
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-b-[6px] border-kp-ink bg-kp-ocean-deep text-white shadow-md"
        >
          <Volume2 size={30} aria-hidden />
        </button>
        </div>
      ) : null}

      {drag && dragged && (
        <div
          className="pointer-events-none fixed z-50 h-[96px] w-[96px] -translate-x-1/2 -translate-y-1/2 rounded-[22px] bg-kp-cream p-2 shadow-xl opacity-90"
          style={{ left: drag.x, top: drag.y }}
          aria-hidden
        >
          <ItemArt item={activity.kind === "basket" ? undefined : dragged} object={activity.kind === "basket" ? activity.object : undefined} />
        </div>
      )}
      <span className="sr-only">{inBasket}</span>
    </div>
  );
}

export { handsOnCorrectAnswer };

import { NewHandsOnQuestion } from "./NewHandsOnQuestion";

/** Picks the classic drag activities or one of the NL-17 activities. */
export function HandsOnQuestion(props: HandsOnQuestionProps) {
  const kind = props.question.activity.kind;
  if (kind === "tens" || kind === "sound" || kind === "pattern") return <NewHandsOnQuestion {...props} />;
  return <ClassicHandsOnQuestion {...props} />;
}
