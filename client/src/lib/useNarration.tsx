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
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTextToSpeech } from "@/hooks/useTextToSpeech";
import { setAriTalking } from "./playSounds";
import { useAuth } from "./useAuth";

interface SequenceOptions {
  /** Called as each line starts, for example to light up the matching picture. */
  readonly onLine?: (index: number) => void;
  readonly mode?: "auto" | "replay";
}

interface NarrationContextType {
  /** Speak text aloud and (if a child is signed in) log a fluency signal. */
  readonly speak: (text: string, mode?: "auto" | "replay") => void;
  /** Speak lines one after another, each waiting for the one before. Resolves true when
   * all were heard, false when something newer took over. */
  readonly speakSequence: (lines: ReadonlyArray<string>, options?: SequenceOptions) => Promise<boolean>;
  readonly stop: () => void;
  readonly isTalking: boolean;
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
  const { play, stop: stopAudio } = useTextToSpeech({ speed: 0.85 });
  const { child } = useAuth();
  const childIdRef = useRef<string | undefined>(undefined);
  childIdRef.current = child?.id;
  const [isTalking, setIsTalking] = useState(false);
  // Goes up with every new request, so an older sequence knows to stop.
  const turnRef = useRef(0);
  // What the browser refused to play before the first tap.
  const blockedRef = useRef<(() => void) | null>(null);

  const setTalking = useCallback((value: boolean) => {
    setAriTalking(value);
    setIsTalking(value);
  }, []);

  const run = useCallback(
    async (lines: ReadonlyArray<string>, onLine?: (index: number) => void): Promise<boolean> => {
      const turn = ++turnRef.current;
      blockedRef.current = null;
      setTalking(true);
      for (let i = 0; i < lines.length; i++) {
        onLine?.(i);
        const result = await play(lines[i]);
        if (turnRef.current !== turn) return false;
        if (result !== "ended") {
          if (result === "blocked") {
            blockedRef.current = () => void run(lines.slice(i), (n) => onLine?.(i + n));
          }
          setTalking(false);
          return false;
        }
      }
      setTalking(false);
      return true;
    },
    [play, setTalking],
  );

  const recordRequest = useCallback((text: string, mode: "auto" | "replay") => {
    if (childIdRef.current) {
      recordChildSignal(childIdRef.current, "NARRATION_REQUEST", "fluency", {
        mode,
        textLength: text.trim().length,
      });
    }
  }, []);

  const speak = useCallback(
    (text: string, mode: "auto" | "replay" = "auto") => {
      void run([text]);
      recordRequest(text, mode);
    },
    [run, recordRequest],
  );

  const speakSequence = useCallback(
    (lines: ReadonlyArray<string>, options: SequenceOptions = {}) => {
      const spoken = lines.filter((line) => line.trim());
      if (spoken.length === 0) return Promise.resolve(true);
      recordRequest(spoken.join(" "), options.mode ?? "auto");
      return run(spoken, options.onLine);
    },
    [run, recordRequest],
  );

  const stop = useCallback(() => {
    turnRef.current++;
    blockedRef.current = null;
    stopAudio();
    setTalking(false);
  }, [stopAudio, setTalking]);

  // Browsers may refuse sound before the first touch. The first tap anywhere plays what
  // was missed, unless that tap already made Ari say something else.
  useEffect(() => {
    const onTap = () => {
      const missed = blockedRef.current;
      if (!missed) return;
      const turn = turnRef.current;
      window.setTimeout(() => {
        if (turnRef.current === turn && blockedRef.current === missed) missed();
      }, 0);
    };
    window.addEventListener("click", onTap);
    return () => window.removeEventListener("click", onTap);
  }, []);

  // Leaving the child screens ends the line.
  useEffect(() => stop, [stop]);

  const value = useMemo(
    () => ({ speak, speakSequence, stop, isTalking }),
    [speak, speakSequence, stop, isTalking],
  );
  return <NarrationContext.Provider value={value}>{children}</NarrationContext.Provider>;
}

export function useNarration(): NarrationContextType {
  const ctx = useContext(NarrationContext);
  if (!ctx) {
    throw new Error("useNarration must be used within a NarrationProvider");
  }
  return ctx;
}
