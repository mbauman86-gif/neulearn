/** A big rounded panel over the island, with Ari beside it. Used for asking, showing and
 * trying again. Always has a way out that a child can see. */
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { AriCub, type AriMood } from "../primitives/AriCub";
import { KidButton } from "../primitives/KidButton";

export interface KidPanelProps {
  readonly label: string;
  readonly testId: string;
  readonly mood?: AriMood;
  readonly onClose?: () => void;
  readonly children: ReactNode;
}

export function KidPanel({ label, testId, mood = "idle", onClose, children }: KidPanelProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-kp-ink/45 p-4 animate-kp-fade"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid={testId}
    >
      <div className="relative w-full max-w-lg rounded-[44px] border-b-[10px] border-kp-sand-deep bg-kp-cream px-6 pb-7 pt-5 shadow-2xl flex flex-col items-center gap-5 text-center">
        {onClose && (
          <KidButton label="Close" onClick={onClose} className="absolute right-4 top-4" data-testid={`${testId}-close`}>
            <X size={32} strokeWidth={3} aria-hidden />
          </KidButton>
        )}
        <AriCub className="w-40 h-40" mood={mood} />
        {children}
      </div>
    </div>
  );
}
