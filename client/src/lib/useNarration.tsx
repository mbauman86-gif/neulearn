/**
 * NarrationProvider — the app-shell primitive ARCHITECTURE.md §5.1 calls for.
 *
 * Before Slice 1, `useTextToSpeech` was imported directly inside `LessonPlayerCub`
 * and `AssessmentQuestion` only — voice-first inside a lesson, but text-dependent
 * for getting to one (the root cause of the prior attempts' failure, per
 * ARCHITECTURE.md §5). This promotes the SAME engine (unchanged — the server audio
 * cache and hook are already real and working) up to shell scope so every child
 * surface (login, home, nav, lesson) shares one `useNarration()`.
 *
 * It also closes the other Slice 1 gap: every narration event now emits a
 * fluency-channel `NARRATION_REQUEST` signal into the widened `learning_signals`
 * feed (ARCHITECTURE.md §3) — the first code to actually use that Slice 0 schema
 * widening. Fire-and-forget: a dropped signal must never block or delay playback.
 */
import { createContext, useCallback, useContext, useRef, type ReactNode } from "react";
import { useTextToSpeech } from "@/hooks/useTextToSpeech";
import { useAuth } from "./useAuth";

interface NarrationContextType {
  /** Speak text aloud and (if a child is signed in) log a fluency signal. */
  readonly speak: (text: string, mode?: "auto" | "replay") => void;
  readonly stop: () => void;
}

const NarrationContext = createContext<NarrationContextType | undefined>(undefined);

/** Generic child-signal writer — used here for fluency, and reusable anywhere else
 * on the child path that needs to log a disposition/fluency event without pulling
 * in the whole progression engine. Fire-and-forget by design (see file header). */
export function recordChildSignal(
  childId: string,
  signalType: string,
  channel: "mastery" | "disposition" | "fluency",
  data: Record<string, unknown> = {},
): void {
  fetch(`/api/curriculum/signals/${childId}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ signalType, channel, data }),
  }).catch(() => {
    // Silent — a missed disposition/fluency signal must never block the child's
    // narration or navigation. Slice 3's dial-divergence work reads a real feed,
    // but a gap in it is a data-quality issue, not a availability one.
  });
}

export function NarrationProvider({ children }: { children: ReactNode }) {
  const { play, stop } = useTextToSpeech({ speed: 0.85 });
  const { child } = useAuth();
  const childIdRef = useRef<string | undefined>(undefined);
  childIdRef.current = child?.id;

  const speak = useCallback(
    (text: string, mode: "auto" | "replay" = "auto") => {
      play(text);
      if (childIdRef.current) {
        recordChildSignal(childIdRef.current, "NARRATION_REQUEST", "fluency", {
          mode,
          textLength: text.trim().length,
        });
      }
    },
    [play],
  );

  return <NarrationContext.Provider value={{ speak, stop }}>{children}</NarrationContext.Provider>;
}

export function useNarration(): NarrationContextType {
  const ctx = useContext(NarrationContext);
  if (!ctx) {
    throw new Error("useNarration must be used within a NarrationProvider");
  }
  return ctx;
}
