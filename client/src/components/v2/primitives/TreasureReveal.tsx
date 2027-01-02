/** The chest opens and the new treasure pops out. Bigger for a child who lights up for
 * treasures, softer for one who likes it calm. The treasure is the same either way. */
import { useEffect } from "react";
import { ArrowRight } from "lucide-react";
import type { NewTreasure } from "@shared/treasures";
import type { PlayEffects } from "@shared/play";
import { useNarration } from "@/lib/useNarration";
import { treasureLine } from "@/lib/childCopy";
import { playSound } from "@/lib/playSounds";
import { ChestArt, TreasureArt } from "../art/TreasureArt";
import { AriCub } from "./AriCub";
import { KidButton } from "./KidButton";

export interface TreasureRevealProps {
  readonly treasures: ReadonlyArray<NewTreasure>;
  readonly style: PlayEffects["treasureReveal"];
  readonly onDone: () => void;
}

export function TreasureReveal({ treasures, style, onDone }: TreasureRevealProps) {
  const { speakSequence } = useNarration();
  const names = treasures.map((t) => t.id).join(",");
  useEffect(() => {
    if (style !== "soft") playSound.chest();
    const t = window.setTimeout(() => void speakSequence(treasures.map((x) => treasureLine(x.name, x.isSparkle))), 500);
    return () => window.clearTimeout(t);
    // Once per set of treasures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names]);

  const size = treasures.length > 1 ? "w-28 h-28 sm:w-40 sm:h-40" : style === "big" ? "w-52 h-52 sm:w-72 sm:h-72" : style === "soft" ? "w-40 h-40" : "w-48 h-48 sm:w-56 sm:h-56";

  return (
    <div className="relative z-10 flex w-full min-w-0 max-w-full flex-1 flex-col items-center justify-center gap-2 px-4 text-center" data-testid="v2-treasure-reveal" data-style={style}>
      <div className="relative flex max-w-full flex-wrap items-end justify-center gap-2 sm:gap-4">
        {style !== "soft" && (
          <span
            className={`pointer-events-none max-w-[calc(100vw-64px)] max-h-[calc(100vw-64px)] aspect-square absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${style === "big" ? "h-[350px] w-[350px] sm:h-[400px] sm:w-[400px]" : "h-72 w-72 sm:h-80 sm:w-80"}`}
            aria-hidden
          >
            <span className="block h-full w-full rounded-full bg-kp-cream animate-kp-glow" />
          </span>
        )}
        {treasures.map((treasure, i) => (
          <div
            key={`${treasure.id}-${i}`}
            className={`relative ${style === "soft" ? "animate-kp-fade" : "animate-kp-pop"} ${size}`}
            style={{ animationDelay: `${300 + i * 250}ms` }}
            data-testid={`v2-new-treasure-${treasure.id}`}
          >
            <TreasureArt id={treasure.id} sparkles={treasure.isSparkle ? 3 : 0} />
          </div>
        ))}
      </div>
      <p className="relative mt-3 max-w-full break-words rounded-[32px] bg-kp-cream px-5 sm:rounded-full sm:px-7 py-2 font-kp font-extrabold text-[26px] sm:text-[36px] text-kp-ink shadow-md">
        {treasures.map((t) => t.name).join(" and ")}
      </p>
      <div className="flex w-full flex-col items-center justify-center gap-3 sm:flex-row sm:items-end sm:gap-4" data-testid="v2-treasure-actions">
        <div className="flex max-w-full items-end justify-center gap-3 sm:gap-4">
          <AriCub mood="cheer" className="w-24 h-24 shrink-0 sm:w-36 sm:h-36" />
          <div className="w-32 h-28 shrink-0 sm:w-48 sm:h-44" data-testid="v2-treasure-chest"><ChestArt open /></div>
        </div>
        <KidButton label="Back to the island" tone="go" size="huge" onClick={onDone} className="relative sm:mb-4" data-testid="v2-ready-advance-button">
          <ArrowRight size={54} strokeWidth={3.2} aria-hidden />
        </KidButton>
      </div>
    </div>
  );
}
