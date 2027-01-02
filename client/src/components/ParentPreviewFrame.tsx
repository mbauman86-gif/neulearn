import { useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { useNarration } from "@/lib/useNarration";

export function ParentPreviewFrame({ children }: { children: ReactNode }) {
  const { child, isImpersonating, stopImpersonation } = useAuth();
  const { stop } = useNarration();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function back() {
    if (busy) return;
    setBusy(true);
    setError(false);
    stop();
    try {
      await stopImpersonation();
      // Reload into the parent dashboard so no child screen or cached child data remains.
      window.location.replace("/parent/dashboard");
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  return (
    <div className={isImpersonating ? "flex h-[100dvh] flex-col overflow-hidden" : "contents"}>
      {isImpersonating && (
        <div className="relative z-[100] flex h-[72px] shrink-0 items-center justify-between gap-3 bg-slate-900 px-3 text-white" data-testid="parent-preview-bar">
          <button
            type="button"
            onClick={() => void back()}
            disabled={busy}
            data-testid="back-to-parent"
            className="flex min-h-[54px] shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 text-lg font-bold text-slate-900 shadow sm:px-6 sm:text-xl disabled:opacity-70"
          >
            <ArrowLeft size={26} aria-hidden />
            {busy ? "Going back..." : "Back to parent"}
          </button>
          <p className="text-right text-sm leading-tight sm:text-base" role="status">
            {error ? "Could not go back. Please try again." : <>Viewing as {child?.name}. Answers are not scored.</>}
          </p>
        </div>
      )}
      <div className={isImpersonating ? "parent-preview-content relative min-h-0 flex-1 overflow-auto" : "contents"}>
        {children}
      </div>
    </div>
  );
}
