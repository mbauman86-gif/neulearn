import { ParentPreviewFrame } from "./ParentPreviewFrame";
/**
 * ChildShell — the app-shell primitive every child route renders inside
 * (ARCHITECTURE.md §5.1). Slice 1 hard-codes Tier 0 (BUILD-PLAN.md), so this is
 * deliberately thin today: it wraps `NarrationProvider` so `useNarration()` is
 * available on login, home, nav, and lesson alike. `core/interface.resolveTier()`
 * (Slice 3) is what makes this shell tier-aware — NavPattern/DensityTokens land
 * there, not here.
 */
import type { ReactNode } from "react";
import { FaithVisibilityProvider } from "@/lib/faithVisibility";
import { NarrationProvider } from "@/lib/useNarration";

export function ChildShell({ children }: { children: ReactNode }) {
  return (
    <FaithVisibilityProvider>
    <NarrationProvider>
      <div data-testid="child-shell"><ParentPreviewFrame>{children}</ParentPreviewFrame></div>
    </NarrationProvider>
    </FaithVisibilityProvider>
  );
}
