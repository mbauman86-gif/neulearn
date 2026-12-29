/** StuckButton — a raised hand, always in reach. Asks the intervention engine for help,
 * and Ari speaks what it says. */
import { Hand } from "lucide-react";
import { KidButton } from "./KidButton";

export function StuckButton({ onClick, disabled }: { readonly onClick: () => void; readonly disabled?: boolean }) {
  return (
    <KidButton label="Help" tone="cream" onClick={onClick} disabled={disabled} data-testid="v2-stuck-button">
      <Hand size={34} strokeWidth={2.4} aria-hidden />
    </KidButton>
  );
}
