/** "My treasures": every treasure has its own spot on the shelf. Tapping an earned one
 * says its name and puts it on the island, or back in the chest. Ones still to find are
 * a soft shape, never a lock. */
import { useEffect } from "react";
import { Check, X } from "lucide-react";
import { TREASURES } from "@shared/treasures";
import { useNarration } from "@/lib/useNarration";
import { CHEST_EMPTY, CHEST_OPEN, TREASURE_NOT_YET } from "@/lib/childCopy";
import { AriCub } from "../primitives/AriCub";
import { KidButton } from "../primitives/KidButton";
import { ChestArt, TreasureArt } from "../art/TreasureArt";
import type { WorldData } from "./worldTypes";

export interface TreasureChestProps {
  readonly earned: WorldData["treasures"]["earned"];
  readonly onToggle: (id: string, placed: boolean) => void;
  readonly onClose: () => void;
}

export function TreasureChest({ earned, onToggle, onClose }: TreasureChestProps) {
  const { speak, isTalking } = useNarration();
  const isEmpty = earned.length === 0;
  useEffect(() => speak(isEmpty ? CHEST_EMPTY : CHEST_OPEN), [isEmpty, speak]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-kp-ink/45 p-3 sm:p-6 animate-kp-fade"
      role="dialog"
      aria-modal="true"
      aria-label="My treasures"
      data-testid="v2-treasure-chest"
    >
      <div className="relative w-full max-w-[880px] max-h-[94dvh] overflow-y-auto rounded-[44px] border-b-[12px] border-kp-bark-deep bg-kp-bark-light p-4 sm:p-6 shadow-2xl">
        <div className="flex items-center gap-3 pb-4">
          <div className="w-24 h-20 sm:w-28 sm:h-24 shrink-0"><ChestArt open /></div>
          <h2 className="flex-1 font-kp font-extrabold text-[26px] sm:text-[34px] leading-tight text-kp-ink">My treasures</h2>
          <AriCub headOnly mood={isTalking ? "talk" : "idle"} className="hidden sm:block w-20 h-20" />
          <KidButton label="Back to the island" onClick={onClose} data-testid="v2-treasure-chest-close">
            <X size={32} strokeWidth={3} aria-hidden />
          </KidButton>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 sm:gap-4">
          {TREASURES.map((treasure) => {
            const mine = earned.find((t) => t.id === treasure.id);
            return (
              <button
                key={treasure.id}
                type="button"
                onClick={() => (mine ? onToggle(mine.id, !mine.placed) : speak(TREASURE_NOT_YET))}
                aria-label={mine ? `${mine.name}${mine.placed ? ", on the island" : ""}` : "A surprise to find"}
                aria-pressed={mine ? mine.placed : undefined}
                className={`relative aspect-square rounded-[28px] p-3 border-b-[6px] transition-transform active:translate-y-1 ${
                  mine
                    ? mine.placed
                      ? "bg-kp-sun-light border-kp-sun-deep"
                      : "bg-kp-cream border-kp-sand-deep"
                    : "bg-kp-bark/35 border-kp-bark/40"
                }`}
                data-testid={`v2-treasure-${treasure.id}`}
                data-earned={!!mine}
              >
                <TreasureArt
                  id={treasure.id}
                  sparkles={mine?.sparkles}
                  className={`w-full h-full ${mine ? "" : "brightness-0 opacity-20"}`}
                />
                {mine?.placed && (
                  <span className="absolute -top-1 -right-1 w-9 h-9 rounded-full bg-kp-leaf-deep text-white flex items-center justify-center" aria-hidden>
                    <Check size={24} strokeWidth={3.5} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
