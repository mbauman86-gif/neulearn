/**
 * CountingObjects: a small sum as things to touch. Tap an object and it pops and counts
 * up; tapping between them counts the next one. Never blocks the answer tiles.
 */
import { Fragment, useEffect, useState } from "react";
import type { Countables } from "@shared/countables";
import { nounForCount } from "@shared/grammar";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import { Picture } from "../art/Pictures";

export function CountingObjects({ countables }: { countables: Countables }) {
  const { speak } = useNarration();
  // Object numbers in the order they were counted.
  const [counted, setCounted] = useState<number[]>([]);
  const total = countables.groups.reduce((a, b) => a + b, 0);
  const key = `${countables.object}-${countables.groups.join("-")}`;
  useEffect(() => setCounted([]), [key]);

  const count = (target: EventTarget) => {
    // All counted: the next tap starts again.
    const done = counted.length === total ? [] : counted;
    const tapped = target instanceof Element ? target.closest<HTMLElement>("[data-object]")?.dataset.object : undefined;
    const wanted = tapped === undefined ? -1 : Number(tapped);
    const next = wanted >= 0 && !done.includes(wanted) ? wanted : Array.from({ length: total }, (_, i) => i).find((i) => !done.includes(i))!;
    const now = [...done, next];
    setCounted(now);
    playSound.count(now.length);
    speak(String(now.length));
  };

  const size = total <= 10 ? "w-14 h-14 sm:w-[72px] sm:h-[72px]" : "w-9 h-9 sm:w-12 sm:h-12";
  const perRow = 5;
  let start = 0;
  return (
    <button
      type="button"
      onClick={(e) => count(e.target)}
      aria-label={`Count the ${nounForCount(countables.object, total)}. ${counted.length} counted.`}
      className={`flex min-h-[96px] max-w-full ${total > 6 ? "max-sm:flex-col" : ""} flex-wrap items-center justify-center gap-3 sm:gap-5 rounded-[32px] border-b-[6px] border-kp-leaf-mid bg-kp-leaf-light px-4 sm:px-6 py-3 shadow-md`}
      data-testid="v2-counting-objects"
      data-counted={counted.length}
    >
      {countables.groups.map((amount, g) => {
        const first = start;
        start += amount;
        if (amount === 0) return null;
        return (
          <Fragment key={g}>
            {g > 0 && <span className="font-kp-learn text-[40px] sm:text-[52px] font-bold leading-none text-kp-ink" aria-hidden>+</span>}
            <span
              className="grid justify-items-center gap-1.5"
              style={{ gridTemplateColumns: `repeat(${Math.min(amount, perRow)}, auto)` }}
            >
              {Array.from({ length: amount }, (_, i) => {
                const n = first + i;
                const place = counted.indexOf(n);
                return (
                  <span key={n} data-object={n} className={`relative block ${size}`}>
                    <span className={`block h-full w-full ${place >= 0 ? "animate-kp-pop" : ""}`}>
                      <Picture name={countables.object} />
                    </span>
                    {place >= 0 && (
                      <span className={`absolute -bottom-1 -right-1 flex items-center justify-center rounded-full bg-kp-ink font-kp-learn font-bold leading-none text-kp-cream ${total <= 10 ? "h-8 w-8 text-[20px]" : "h-6 w-6 text-[14px]"}`}>
                        {place + 1}
                      </span>
                    )}
                  </span>
                );
              })}
            </span>
          </Fragment>
        );
      })}
    </button>
  );
}
