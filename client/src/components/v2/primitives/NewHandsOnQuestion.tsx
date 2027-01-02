/**
 * NL-17 new hands-on activities for pre-readers.
 *
 *  - Tens and ones: drag tens sticks and ones cubes onto two mats to make a number.
 *  - Sound match: Ari says a sound; tap (or drag) the picture that starts with it.
 *  - Pattern finisher: a picture pattern with an empty spot; pick what comes next.
 *
 * Same rules as the basket, sort and match activities: spoken prompt on open, a replay
 * speaker, targets at least 64px, tap works as well as drag, a spoken Done label, a kind
 * retry after a miss, and after three misses it is done together (not saved as correct).
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, Volume2 } from "lucide-react";
import type { HandsOnActivity, HandsOnItem } from "@shared/handsOn";
import { handsOnAnswerMatches, handsOnDisplayPrompt, handsOnHint, handsOnSpokenPrompt } from "@shared/handsOn";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import { GOOD_TRY, LETS_DO_IT_TOGETHER, RIGHT_AFTER_RETRY, RIGHT_ANSWER, DID_IT_TOGETHER } from "@/lib/childCopy";
import { KP } from "@/lib/kpColors";
import { Picture } from "../art/Pictures";
import { KidButton } from "./KidButton";
import type { HandsOnQuestionProps } from "./HandsOnQuestion";

const DONE_LABEL = "Done. When you are finished, tap the green check mark.";
const MISSES_BEFORE_TOGETHER = 3;
const TRAY = "tray";
const oneOf = (lines: ReadonlyArray<string>) => lines[Math.floor(Math.random() * lines.length)];

function TenStick({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 100" className={className} aria-hidden focusable="false">
      <rect x="8" y="3" width="24" height="94" rx="5" fill={KP.sun} stroke={KP.ink} strokeWidth="3" />
      {Array.from({ length: 9 }, (_, i) => (
        <line key={i} x1="8" x2="32" y1={12 + i * 9.4} y2={12 + i * 9.4} stroke={KP.ink} strokeWidth="2" />
      ))}
    </svg>
  );
}

function OneCube({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden focusable="false">
      <rect x="4" y="4" width="32" height="32" rx="6" fill={KP.ocean} stroke={KP.ink} strokeWidth="3" />
    </svg>
  );
}

export function NewHandsOnQuestion({ question, lead, onSubmit, onTogether, missed, paused = false }: HandsOnQuestionProps) {
  const activity = question.activity;
  const spokenPrompt = handsOnSpokenPrompt(activity, question.prompt);
  const displayPrompt = handsOnDisplayPrompt(activity, question.prompt);
  const { speak, speakSequence, stop } = useNarration();
  const spokenFor = useRef<string | null>(null);

  const [tens, setTens] = useState(0);
  const [ones, setOnes] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState<"right" | "together" | null>(null);
  const [hover, setHover] = useState(false);
  const dragStart = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const dropZone = useRef<HTMLElement | null>(null);
  const misses = missed.length;
  const together = done === null && misses >= MISSES_BEFORE_TOGETHER;
  const locked = done !== null;

  const items: HandsOnItem[] = activity.kind === "sound" || activity.kind === "pattern" ? activity.items : [];

  useEffect(() => {
    setTens(0);
    setOnes(0);
    setPicked(null);
    setSelected(null);
    setDone(null);
  }, [question.questionId]);

  useEffect(() => {
    if (paused || spokenFor.current === question.questionId) return;
    const t = window.setTimeout(() => {
      spokenFor.current = question.questionId;
      const tail = activity.kind === "tens" && !together ? [DONE_LABEL] : [];
      void speakSequence([...(lead ? [lead] : []), spokenPrompt, ...tail, ...(together ? [LETS_DO_IT_TOGETHER] : [])]);
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.questionId, paused]);

  function judge(code: string) {
    stop();
    if (together) {
      setDone("together");
      playSound.right();
      speak(DID_IT_TOGETHER);
      onTogether();
      return;
    }
    if (handsOnAnswerMatches(activity, code)) {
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
    if (activity.kind !== "tens") window.setTimeout(() => setPicked(null), 700);
  }

  function showTogether() {
    if (activity.kind === "tens") {
      setTens(Math.floor(activity.target / 10));
      setOnes(activity.target % 10);
    } else if (activity.kind === "sound" || activity.kind === "pattern") {
      setPicked(activity.answerId);
    }
    setDone("together");
    playSound.right();
    speak(DID_IT_TOGETHER);
    onTogether();
  }

  function pick(id: string) {
    if (locked) return;
    if (together) {
      showTogether();
      return;
    }
    setPicked(id);
    playSound.pop();
    judge(id);
  }

  function addPiece(id: string) {
    if (locked || activity.kind !== "tens") return;
    if (id === "ten" && tens < activity.tensAvailable) {
      setTens(tens + 1);
      playSound.pop();
      speak("ten");
    } else if (id === "one" && ones < activity.onesAvailable) {
      setOnes(ones + 1);
      playSound.pop();
      speak("one");
    }
    setSelected(null);
  }

  function onPointerDown(e: ReactPointerEvent, id: string) {
    if (locked || together) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragStart.current = { id, x: e.clientX, y: e.clientY, moved: false };
  }
  function overZone(x: number, y: number) {
    const el = dropZone.current;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return x >= r.left - 36 && x <= r.right + 36 && y >= r.top - 36 && y <= r.bottom + 36;
  }
  function onPointerMove(e: ReactPointerEvent) {
    const s = dragStart.current;
    if (!s) return;
    if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 8) return;
    s.moved = true;
    setDrag({ id: s.id, x: e.clientX, y: e.clientY });
    setHover(overZone(e.clientX, e.clientY));
  }
  function onPointerUp(e: ReactPointerEvent) {
    const s = dragStart.current;
    dragStart.current = null;
    setDrag(null);
    setHover(false);
    if (!s) return;
    if (!s.moved) {
      if (activity.kind === "tens") setSelected((cur) => (cur === s.id ? null : s.id));
      else pick(s.id);
      return;
    }
    if (overZone(e.clientX, e.clientY)) {
      if (activity.kind === "tens") addPiece(s.id);
      else pick(s.id);
    }
  }

  const moveRef = useRef(onPointerMove);
  const upRef = useRef(onPointerUp);
  moveRef.current = onPointerMove;
  upRef.current = onPointerUp;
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

  const pieceButton = (id: "ten" | "one", left: number) => (
    <button
      key={id}
      type="button"
      disabled={locked || left <= 0}
      onPointerDown={(e) => onPointerDown(e, id)}
      aria-label={id === "ten" ? "tens stick" : "ones cube"}
      data-testid={`hands-${id}-piece`}
      className={
        "relative touch-none select-none rounded-[22px] border-b-[6px] border-kp-sand-deep bg-kp-cream shadow-md flex items-center justify-center h-[88px] w-[72px] p-2 disabled:opacity-40 " +
        (selected === id ? "ring-8 ring-kp-sun -translate-y-1 " : "")
      }
      style={{ touchAction: "none" }}
    >
      {id === "ten" ? <TenStick className="h-full w-auto" /> : <OneCube className="h-[40px] w-[40px]" />}
    </button>
  );

  const zoneClass =
    "relative flex w-full flex-col items-center justify-center rounded-[32px] border-[5px] border-dashed px-2 py-3 transition-colors " +
    (hover ? "border-kp-leaf-deep bg-kp-leaf-light " : selected ? "border-kp-sun-deep bg-kp-sun-light " : "border-kp-bark bg-kp-cream/70 ");

  return (
    <div className="flex w-full flex-col items-center gap-3 sm:gap-4" data-testid="v2-hands-on" data-kind={activity.kind} data-misses={misses}>
      <div className="flex max-w-3xl items-center gap-4 rounded-[36px] bg-kp-cream py-3 pl-3 pr-6 shadow-md">
        <KidButton label="Hear the question again" tone="speaker" onClick={() => speak(spokenPrompt, "replay")} data-testid="v2-assessment-prompt-replay">
          <Volume2 size={32} strokeWidth={2.6} aria-hidden />
        </KidButton>
        <p className="font-kp-learn text-[22px] sm:text-[32px] font-bold leading-tight text-kp-ink" data-testid="hands-prompt">{displayPrompt}</p>
        {activity.kind === "sound" && (
          <span className="font-kp-learn text-[44px] font-bold text-kp-ink" data-testid="hands-sound-letter" aria-hidden>{activity.letter}</span>
        )}
      </div>

      {activity.kind === "pattern" && (
        <div className="flex max-w-3xl flex-wrap items-center justify-center gap-2" data-testid="hands-pattern-row">
          {activity.sequence.map((p, i) => (
            <span key={i} className="flex h-[64px] w-[64px] items-center justify-center rounded-[18px] bg-kp-cream p-1 shadow">
              <Picture name={p} className="h-full w-full" />
            </span>
          ))}
          <span
            ref={(el) => {
              dropZone.current = el;
            }}
            className={"flex h-[72px] w-[72px] items-center justify-center rounded-[18px] border-[5px] border-dashed p-1 " + (hover ? "border-kp-leaf-deep bg-kp-leaf-light" : "border-kp-bark bg-kp-cream/60")}
            data-testid="hands-pattern-slot"
            aria-label="empty spot"
          >
            {picked && <Picture name={items.find((it) => it.id === picked)?.picture ?? "star"} className="h-full w-full" />}
            {!picked && <span className="font-kp text-[36px] font-extrabold text-kp-ink">?</span>}
          </span>
        </div>
      )}

      {activity.kind === "tens" && (
        <>
          <div className="flex min-h-[96px] w-full max-w-3xl flex-wrap items-center justify-center gap-4 rounded-[32px] bg-kp-sand/60 p-3" data-testid="hands-tray">
            {pieceButton("ten", activity.tensAvailable - tens)}
            {pieceButton("one", activity.onesAvailable - ones)}
          </div>
          <div
            ref={(el) => {
              dropZone.current = el;
            }}
            role="button"
            tabIndex={0}
            aria-label="tens and ones mats"
            onClick={() => selected && addPiece(selected)}
            data-testid="hands-tens-mats"
            className={zoneClass + " min-h-[150px] max-w-3xl"}
          >
            <div className="flex w-full items-end justify-center gap-4">
              <div className="flex min-h-[110px] flex-1 flex-col items-center justify-end rounded-[24px] bg-kp-sun-light p-2" data-testid="hands-tens-mat" data-count={tens}>
                <div className="flex flex-wrap items-end justify-center gap-1">
                  {Array.from({ length: tens }, (_, i) => (
                    <button key={i} type="button" disabled={locked} aria-label="take away a tens stick" onClick={(e) => { e.stopPropagation(); if (!locked) setTens(tens - 1); }} className="flex h-[88px] w-[64px] items-center justify-center">
                      <TenStick className="h-full w-[32px]" />
                    </button>
                  ))}
                </div>
                <span className="font-kp text-[20px] font-extrabold text-kp-ink">tens</span>
              </div>
              <div className="flex min-h-[110px] flex-1 flex-col items-center justify-end rounded-[24px] bg-kp-sky p-2" data-testid="hands-ones-mat" data-count={ones}>
                <div className="flex flex-wrap items-center justify-center gap-1">
                  {Array.from({ length: ones }, (_, i) => (
                    <button key={i} type="button" disabled={locked} aria-label="take away a ones cube" onClick={(e) => { e.stopPropagation(); if (!locked) setOnes(ones - 1); }} className="flex h-[64px] w-[64px] items-center justify-center">
                      <OneCube className="h-[44px] w-[44px]" />
                    </button>
                  ))}
                </div>
                <span className="font-kp text-[20px] font-extrabold text-kp-ink">ones</span>
              </div>
            </div>
            <p className="mt-2 font-kp-learn text-[32px] font-bold text-kp-ink" data-testid="hands-tens-total">{tens * 10 + ones}</p>
          </div>
        </>
      )}

      {(activity.kind === "sound" || activity.kind === "pattern") && (
        <div
          ref={activity.kind === "sound" ? (el) => { dropZone.current = el; } : undefined}
          className={"flex min-h-[96px] w-full max-w-3xl flex-wrap items-center justify-center gap-4 rounded-[32px] p-3 " + (activity.kind === "sound" ? "bg-kp-sand/60" : "")}
          data-testid="hands-choices"
        >
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              disabled={locked}
              onPointerDown={(e) => onPointerDown(e, it.id)}
              aria-label={it.label}
              data-testid={"hands-item-" + it.id}
              data-picked={picked === it.id ? "yes" : "no"}
              className={
                "relative touch-none select-none rounded-[22px] border-b-[6px] border-kp-sand-deep bg-kp-cream shadow-md flex items-center justify-center h-[80px] w-[80px] sm:h-[96px] sm:w-[96px] p-2 " +
                (picked === it.id ? "ring-8 ring-kp-sun " : "")
              }
              style={{ touchAction: "none" }}
            >
              <Picture name={it.picture} className="h-full w-full" />
            </button>
          ))}
        </div>
      )}

      {together ? (
        <button
          type="button"
          onClick={showTogether}
          data-testid="hands-together"
          className="flex min-h-[80px] items-center gap-3 rounded-[32px] bg-kp-sun px-8 font-kp text-[26px] font-extrabold text-kp-ink shadow-md ring-8 ring-kp-sun-light animate-kp-glow"
        >
          Let's do this one together
        </button>
      ) : activity.kind === "tens" ? (
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={locked}
            onClick={() => judge(`${tens},${ones}`)}
            data-testid="hands-done"
            aria-label="Done. Check my answer"
            className="flex h-[72px] w-[112px] sm:h-[88px] sm:w-[120px] items-center justify-center rounded-full bg-kp-leaf-deep text-white shadow-md transition-transform active:translate-y-1 disabled:opacity-60"
          >
            <Check size={52} strokeWidth={3.5} aria-hidden />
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

      {drag && (
        <div className="pointer-events-none fixed z-50 h-[80px] w-[80px] -translate-x-1/2 -translate-y-1/2 rounded-[22px] bg-kp-cream p-2 shadow-xl opacity-90" style={{ left: drag.x, top: drag.y }} aria-hidden>
          {drag.id === "ten" ? <TenStick className="h-full w-auto mx-auto" /> : drag.id === "one" ? <OneCube className="h-[44px] w-[44px]" /> : <Picture name={items.find((it) => it.id === drag.id)?.picture ?? "star"} className="h-full w-full" />}
        </div>
      )}
    </div>
  );
}
