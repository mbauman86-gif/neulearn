/** BreakButton — rest. Always goes home, and the lesson waits where the child left it. */
import { Moon } from "lucide-react";
import { KidButton } from "./KidButton";

export function BreakButton({ onClick }: { readonly onClick: () => void }) {
  return (
    <KidButton label="Rest" tone="berry" onClick={onClick} data-testid="v2-break-button">
      <Moon size={34} strokeWidth={2.4} aria-hidden />
    </KidButton>
  );
}
