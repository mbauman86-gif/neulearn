/** ReadyAdvanceButton — the big green arrow. A soft light glows behind it once Ari is done
 * talking, so it feels like an invitation and not a push. The button itself never moves:
 * small fingers need it to stay put. */
import { ArrowRight } from "lucide-react";
import { KidButton } from "./KidButton";

export interface ReadyAdvanceButtonProps {
  readonly onClick: () => void;
  readonly disabled?: boolean;
  /** Ari has finished here. */
  readonly inviting?: boolean;
}

export function ReadyAdvanceButton({ onClick, disabled = false, inviting = false }: ReadyAdvanceButtonProps) {
  return (
    <div className="relative">
      {inviting && <span className="absolute -inset-2 rounded-full bg-kp-sun-light animate-kp-glow" aria-hidden />}
      <KidButton
        label="Keep going"
        tone="go"
        size="huge"
        onClick={onClick}
        disabled={disabled}
        className="relative"
        data-testid="v2-ready-advance-button"
      >
        <ArrowRight size={54} strokeWidth={3.2} aria-hidden />
      </KidButton>
    </div>
  );
}
