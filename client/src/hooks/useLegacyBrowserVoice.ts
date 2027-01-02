import { useCallback, useEffect, useMemo, useRef } from "react";
import { useFaithVisibility } from "@/lib/faithVisibility";
import { removeFaithSentences } from "@shared/faithFilter";

export type BrowserSpeechResult = "ended" | "stopped" | "blocked";

/** Roughly how long a line takes to say. Used when a voice never reports its end. */
export function estimateSpeechMs(text: string, speed: number): number {
  const words = text.split(/\s+/).length;
  return Math.max(900, 400 + (words * 340) / speed);
}

/** Browser narration shared by the new and the older lesson screens. */
export function startBrowserVoice(
  trimmed: string,
  speed: number,
  settle: (result: BrowserSpeechResult) => void,
  setTimer: (timer: number) => void,
  isDone: () => boolean,
  onBoundary?: (charIndex: number) => void,
): void {
  if (isDone()) return;
  const estimate = estimateSpeechMs(trimmed, speed);
  const deadline = Date.now() + estimate * 3;
  // Some devices have no voice and never report an end, so time it instead.
  const checkOver = () => {
    if (window.speechSynthesis?.speaking && Date.now() < deadline) {
      setTimer(window.setTimeout(checkOver, 250));
    } else {
      settle("ended");
    }
  };
  setTimer(window.setTimeout(checkOver, estimate));
  try {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(trimmed);
    utterance.rate = speed;
    utterance.onend = () => settle("ended");
    utterance.onerror = (e) => {
      if (e.error === "not-allowed") settle("blocked");
    };
    if (onBoundary) utterance.onboundary = (e) => onBoundary(e.charIndex);
    window.speechSynthesis.speak(utterance);
  } catch {
    // Best-effort fallback; a throw here must never block the child's UI.
  }
}

/** Only service and network failures fall back. Denied or hidden content stays silent. */
export class AudioDeniedError extends Error {}

/** If the response offers browser speech, return true. Otherwise keep the normal error. */
export async function isBrowserFallbackResponse(response: Response): Promise<boolean> {
  if (response.status >= 400 && response.status < 500) {
    throw new AudioDeniedError("Failed to generate audio");
  }
  if (!response.ok) return true;
  return false;
}

export async function jsonOrNull(response: Response): Promise<any> {
  try {
    return await response.clone().json();
  } catch {
    return null;
  }
}

/** Lifecycle of browser narration on an older lesson screen. */
export function useLegacyBrowserVoice(resetKey: string) {
  const visibility = useFaithVisibility();
  const visibilityRef = useRef(visibility);
  visibilityRef.current = visibility;
  const activeRef = useRef<((result: BrowserSpeechResult) => void) | null>(null);
  const generation = useRef(0);

  const cancel = useCallback(() => {
    generation.current++;
    activeRef.current?.("stopped");
  }, []);

  useEffect(() => {
    return () => cancel();
  }, [resetKey, cancel]);

  const token = useCallback(() => generation.current, []);
  const isCurrent = useCallback((t: number) => t === generation.current, []);

  const speak = useCallback((text: string, onStart?: () => void, onBoundary?: (charIndex: number) => void): Promise<BrowserSpeechResult> => {
    const v = visibilityRef.current;
    const trimmed = (v.hidden || (v.childId && !v.allowed) ? removeFaithSentences(text) : text).trim();
    if (!trimmed) return Promise.resolve("ended");
    activeRef.current?.("stopped");
    return new Promise((resolve) => {
      let done = false;
      let timer: number | undefined;
      const settle = (result: BrowserSpeechResult) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        if (activeRef.current === stop) {
          activeRef.current = null;
          if (result === "stopped") {
            try { window.speechSynthesis?.cancel(); } catch { /* already stopped */ }
          }
        }
        resolve(result);
      };
      const stop = (result: BrowserSpeechResult) => settle(result);
      activeRef.current = stop;
      onStart?.();
      if (!window.speechSynthesis) {
        settle("blocked");
        return;
      }
      startBrowserVoice(trimmed, 0.85, settle, (t) => { timer = t; }, () => done, onBoundary);
    });
  }, []);

  return useMemo(() => ({ speak, cancel, token, isCurrent }), [speak, cancel, token, isCurrent]);
}
