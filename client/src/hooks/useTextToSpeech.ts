import { useFaithVisibility } from "@/lib/faithVisibility";
import { removeFaithSentences } from "@shared/faithFilter";
/**
 * useTextToSpeech — small helper for the AssessmentQuestion (and other places
 * where the kid needs a passage spoken without the full karaoke word-by-word
 * highlighting).
 *
 * Hits POST /api/audio-cache (idempotent — same text = cache hit, no OpenAI
 * spend after first call). Returns a `play(text)` function the caller can
 * trigger on mount, on tap, or anywhere else. The promise it returns settles when
 * the line is over, so lines can be spoken one after another.
 *
 * Critical for non-readers: the AssessmentQuestion component auto-plays the
 * prompt on mount and exposes per-option speakers so the kid can hear each
 * option before choosing.
 */
import { useCallback, useRef } from "react";

interface AudioCachePayload {
  id: string;
  audio: string; // base64
  audioType: string; // "audio/mpeg"
  duration: number;
  cached: boolean;
}

export interface UseTextToSpeechOptions {
  /** Playback rate. 0.85 is the default Cub register speed. */
  readonly speed?: number;
}

/** ended: the line is over. stopped: something newer took over. blocked: the browser
 * wants a tap before it allows sound. */
export type SpeechResult = "ended" | "stopped" | "blocked";

/** Roughly how long a line takes to say. Used when a voice never reports its end. */
function estimateMs(text: string, speed: number): number {
  const words = text.split(/\s+/).length;
  return Math.max(900, 400 + (words * 340) / speed);
}

export function useTextToSpeech(options: UseTextToSpeechOptions = {}) {
  const visibility = useFaithVisibility();
  const visibilityRef = useRef(visibility);
  visibilityRef.current = visibility;
  const speed = options.speed ?? 0.85;
  // Map of text → object URL of decoded audio, so repeats during the same session
  // don't even hit the cache endpoint.
  const cacheRef = useRef<Map<string, string>>(new Map());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // The line being spoken now. A newer line settles it as "stopped".
  const settleRef = useRef<((result: SpeechResult) => void) | null>(null);

  const stop = useCallback(() => {
    settleRef.current?.("stopped");
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const play = useCallback(
    (text: string): Promise<SpeechResult> => {
      const trimmed = (visibilityRef.current.hidden ? removeFaithSentences(text) : text).trim();
      if (!trimmed) return Promise.resolve("ended");
      stop();

      return new Promise<SpeechResult>((resolve) => {
        let done = false;
        let timer: number | undefined;
        const settle = (result: SpeechResult) => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          if (settleRef.current === settle) settleRef.current = null;
          resolve(result);
        };
        settleRef.current = settle;

        // Last-resort narration when /api/audio-cache is unreachable (no live OpenAI key,
        // offline, or a 500). Browser TTS isn't as warm as the real voice, but a pre-reader
        // hearing something beats hearing nothing. Best-effort, never throws.
        const speakWithBrowser = () => {
          if (done) return;
          const estimate = estimateMs(trimmed, speed);
          const deadline = Date.now() + estimate * 3;
          // Some devices have no voice and never report an end, so time it instead.
          const checkOver = () => {
            if (window.speechSynthesis?.speaking && Date.now() < deadline) {
              timer = window.setTimeout(checkOver, 250);
            } else {
              settle("ended");
            }
          };
          timer = window.setTimeout(checkOver, estimate);
          try {
            if (!window.speechSynthesis) return;
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(trimmed);
            utterance.rate = speed;
            utterance.onend = () => settle("ended");
            utterance.onerror = (e) => {
              if (e.error === "not-allowed") settle("blocked");
            };
            window.speechSynthesis.speak(utterance);
          } catch {
            // Best-effort fallback; a throw here must never block the child's UI.
          }
        };

        const playUrl = (url: string) => {
          if (done) return;
          const audio = (audioRef.current ??= new Audio());
          audio.onended = () => settle("ended");
          audio.src = url;
          audio.playbackRate = speed;
          audio.play().catch((err: unknown) => {
            const name = (err as { name?: string } | null)?.name;
            // Autoplay can fail before any user gesture. The narration provider plays the
            // line again on the first tap. A file that will not play uses the browser voice.
            if (name === "NotAllowedError") settle("blocked");
            else if (name !== "AbortError") speakWithBrowser();
          });
        };

        const known = cacheRef.current.get(trimmed);
        if (known) {
          playUrl(known);
          return;
        }
        fetch("/api/audio-cache", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: trimmed }),
        })
          .then(async (res) => {
            if (!res.ok) throw new Error(`audio ${res.status}`);
            const body = (await res.json()) as AudioCachePayload | { fallback: string };
            // Paid AI voice is off and the passage is not cached: the server returns a
            // fallback marker with no audio. Speak with the browser voice exactly once
            // (no throw, so the catch-fallback does not also fire).
            if (!("audio" in body) || !body.audio) {
              speakWithBrowser();
              return;
            }
            const blob = new Blob([Uint8Array.from(atob(body.audio), (c) => c.charCodeAt(0))], {
              type: body.audioType,
            });
            const url = URL.createObjectURL(blob);
            cacheRef.current.set(trimmed, url);
            playUrl(url);
          })
          // Offline or no key: fall back to the browser's own voice rather than
          // leaving a non-reader with silence.
          .catch(speakWithBrowser);
      });
    },
    [speed, stop],
  );

  return { play, stop };
}
