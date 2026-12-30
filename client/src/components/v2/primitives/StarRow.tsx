/** Five stars filling up, with a flag planted at the best so far. The only one the child
 * is ever measured against is the child. */
import { nounForCount } from "@shared/grammar";
import { KP } from "@/lib/kpColors";

export function StarRow({ filled, total, best }: { filled: number; total: number; best: number }) {
  return (
    <div
      className="relative mt-11 flex items-end gap-1 rounded-full bg-kp-cream px-4 py-2 shadow-md sm:gap-3 sm:px-6"
      role="img"
      aria-label={`${filled} of ${total} ${nounForCount("star", total)}. Best so far: ${best}.`}
      data-testid="v2-star-row"
      data-filled={filled}
      data-best={best}
    >
      {Array.from({ length: total }, (_, i) => {
        const on = i < filled;
        return (
          <div key={i} className="relative w-14 h-14 sm:w-[72px] sm:h-[72px]">
            {best > 0 && i === best - 1 && (
              <svg viewBox="0 0 50 56" className="absolute bottom-[92%] left-1/2 w-11 h-12" style={{ marginLeft: -7 }} aria-hidden data-testid="v2-best-flag">
                <path d="M8 54 V6" stroke={KP.bark} strokeWidth="6" strokeLinecap="round" />
                <path d="M11 8 Q24 2 34 9 Q40 12 47 9 V31 Q38 35 31 31 Q22 26 11 31Z" fill={KP.coral} />
                <path d="M28 12 L30.6 17 L36 17.6 L32 21.4 L33 27 L28 24.2 L23 27 L24 21.4 L20 17.6 L25.4 17Z" fill={KP.sun} />
              </svg>
            )}
            <svg viewBox="0 0 100 100" className={`w-full h-full ${on ? "animate-kp-pop" : ""}`} aria-hidden>
              <path
                d="M50 9 L62 36 L91 39 L69 58 L76 88 L50 72 L24 88 L31 58 L9 39 L38 36Z"
                fill={on ? KP.sun : KP.white}
                stroke={on ? KP["sun-deep"] : KP["sand-deep"]}
                strokeWidth="7"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        );
      })}
    </div>
  );
}
