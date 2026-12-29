/** Rest: Ari naps under the stars. Tap him to come back. The door lets another child in,
 * and is hidden when a parent is looking around as the child. */
import { useEffect } from "react";
import { DoorOpen } from "lucide-react";
import { useNarration } from "@/lib/useNarration";
import { RESTING, SWITCH_CHILD_HINT } from "@/lib/childCopy";
import { AriCub } from "../primitives/AriCub";
import { KidButton } from "../primitives/KidButton";
import { SeaBackdrop } from "./Seascape";

export function RestScreen({ onWake, onSwitchChild }: { onWake: () => void; onSwitchChild?: () => void }) {
  const { speakSequence } = useNarration();
  const canSwitch = !!onSwitchChild;
  useEffect(() => {
    void speakSequence(canSwitch ? [RESTING, SWITCH_CHILD_HINT] : [RESTING]);
  }, [canSwitch, speakSequence]);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden animate-kp-fade" data-testid="v2-rest-screen">
      <SeaBackdrop night />
      <div className="absolute inset-0 flex flex-col items-center justify-end pb-[140px] sm:pb-[9vh]">
        <button
          type="button"
          onClick={onWake}
          aria-label="Wake Ari and keep playing"
          className="relative transition-transform active:scale-95"
          data-testid="v2-rest-wake"
        >
          <AriCub mood="nap" className="w-[min(78vw,430px)] h-auto" />
          <span className="absolute right-[6%] top-[-6%] font-kp font-extrabold text-kp-cream animate-kp-bob" aria-hidden>
            <span className="text-[30px]">z</span>
            <span className="text-[42px]">z</span>
            <span className="text-[56px]">z</span>
          </span>
        </button>
      </div>
      {onSwitchChild && (
        <KidButton
          label="Let someone else play"
          tone="sun"
          size="huge"
          onClick={onSwitchChild}
          className="absolute bottom-6 right-6"
          data-testid="v2-rest-door"
        >
          <DoorOpen size={48} strokeWidth={2.4} aria-hidden />
        </KidButton>
      )}
    </div>
  );
}
