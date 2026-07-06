/**
 * useKaraoke — reads a text passage aloud with word-level highlighting.
 *
 * Per .stitch/DESIGN.md §7.2:
 *   - Active word gets a soft warm-amber radial glow (NOT a yellow rectangle)
 *   - Already-read words fade to ink-tertiary
 *   - Adjustable speed (0.7× / 0.85× / 1.0×); decoding-friendly default for new readers
 *
 * Audio source priority:
 *   1. If `audioCacheId` is provided, fetch from `/api/audio-cache/:id` — returns the
 *      cached MP3 + word timestamps from the `lesson_audio_cache` table. This is the
 *      production path; once one read-along is generated, every replay is free.
 *   2. Otherwise, the hook returns plaintext-only state — words are rendered without
 *      audio playback. Graceful fallback for legacy lessons that haven't been TTS'd yet.
 *
 * Ported from the original Replit build's later revision (archive/replit-export on
 * replit-export-archive) — that version fixed a real stale-closure bug the rebuild had
 * regressed to: the RAF tick loop read `activeWordIndex`/`audioBuffer` from the render
 * closure, so once `play()` scheduled the loop it kept comparing against whatever those
 * values were at that instant, never the live ones. This rewrite reads word timestamps
 * and playback speed from refs instead, so the tick loop is never stale, plus proper
 * teardown between `audioCacheId` changes (revoke the old blob URL, null out `onended`
 * before creating the next `Audio`).
 */
import { useEffect, useMemo, useRef, useState, useCallback } from "react";

export type KaraokeSpeed = 0.7 | 0.85 | 1.0;

export interface AudioCacheResponse {
  readonly audio: string; // base64-encoded MP3
  readonly audioType: string; // "audio/mpeg"
  readonly wordTimestamps: ReadonlyArray<{
    readonly word: string;
    readonly start: number; // seconds
    readonly end: number;
  }>;
  readonly duration: number;
}

export interface UseKaraokeOptions {
  readonly text: string;
  readonly audioCacheId?: string;
  readonly defaultSpeed?: KaraokeSpeed;
}

export interface KaraokeState {
  /** Words split from the text, in render order. */
  readonly words: ReadonlyArray<string>;
  /** Index of the currently-spoken word, or -1 if not playing. */
  readonly activeWordIndex: number;
  /** Indexes of already-played words. */
  readonly playedWordIndexes: ReadonlySet<number>;
  readonly isPlaying: boolean;
  readonly isLoading: boolean;
  readonly hasAudio: boolean;
  readonly speed: KaraokeSpeed;
  readonly play: () => void;
  readonly pause: () => void;
  readonly stop: () => void;
  readonly setSpeed: (s: KaraokeSpeed) => void;
  /** Tap a single word to hear it in isolation; the glow pulses once. */
  readonly playWord: (index: number) => void;
}

export function useKaraoke({
  text,
  audioCacheId,
  defaultSpeed = 0.85,
}: UseKaraokeOptions): KaraokeState {
  const words = useMemo(() => text.split(/\s+/).filter(Boolean), [text]);

  const [isLoading, setIsLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const [playedWordIndexes, setPlayedWordIndexes] = useState<Set<number>>(new Set());
  const [speed, setSpeedState] = useState<KaraokeSpeed>(defaultSpeed);
  const [hasAudio, setHasAudio] = useState(false);

  // Stable refs that the RAF loop reads so it never captures stale closure values.
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const timestampsRef = useRef<AudioCacheResponse["wordTimestamps"]>([]);
  const rafRef = useRef<number | null>(null);
  const speedRef = useRef<KaraokeSpeed>(defaultSpeed);

  // Keep speedRef (and any already-playing element) in sync with speed changes.
  useEffect(() => {
    speedRef.current = speed;
    if (audioElRef.current) audioElRef.current.playbackRate = speed;
  }, [speed]);

  // Fetch audio + timestamps when audioCacheId changes.
  useEffect(() => {
    if (!audioCacheId) {
      setHasAudio(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setHasAudio(false);

    fetch(`/api/audio-cache/${audioCacheId}`, { credentials: "include" })
      .then((r) => {
        if (!r.ok) throw new Error("audio fetch failed");
        return r.json() as Promise<AudioCacheResponse>;
      })
      .then((body) => {
        if (cancelled) return;
        timestampsRef.current = body.wordTimestamps ?? [];
        const blob = new Blob(
          [Uint8Array.from(atob(body.audio), (c) => c.charCodeAt(0))],
          { type: body.audioType ?? "audio/mpeg" },
        );
        if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;

        const audio = new Audio(url);
        audio.playbackRate = speedRef.current;
        audio.onended = () => {
          setIsPlaying(false);
          setActiveWordIndex(-1);
          if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        };
        audioElRef.current = audio;
        setHasAudio(true);
      })
      .catch(() => {
        // Silent failure — falls back to plaintext rendering.
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.onended = null;
        audioElRef.current = null;
      }
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setIsPlaying(false);
      setActiveWordIndex(-1);
      setPlayedWordIndexes(new Set());
      setHasAudio(false);
    };
  }, [audioCacheId]);

  // Cleanup blob URL and RAF on unmount.
  useEffect(() => {
    return () => {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // RAF tick — reads from refs only, never stale closures.
  const tick = useCallback(() => {
    const audio = audioElRef.current;
    const ts = timestampsRef.current;
    if (!audio || audio.paused || audio.ended) return;

    const t = audio.currentTime;

    let idx = -1;
    for (let i = 0; i < ts.length; i++) {
      if (t >= ts[i].start && t < ts[i].end) {
        idx = i;
        break;
      }
    }

    setActiveWordIndex(idx);
    if (idx > 0) {
      setPlayedWordIndexes((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (let i = 0; i < idx; i++) {
          if (!next.has(i)) { next.add(i); changed = true; }
        }
        return changed ? next : prev;
      });
    }

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const play = useCallback(() => {
    const audio = audioElRef.current;
    if (!audio) return;
    audio.playbackRate = speedRef.current;
    audio.play().catch(() => undefined);
    setIsPlaying(true);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const pause = useCallback(() => {
    audioElRef.current?.pause();
    setIsPlaying(false);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const stop = useCallback(() => {
    const audio = audioElRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setIsPlaying(false);
    setActiveWordIndex(-1);
    setPlayedWordIndexes(new Set());
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const playWord = useCallback(
    (index: number) => {
      const audio = audioElRef.current;
      const ts = timestampsRef.current;

      if (!audio || !ts.length) {
        // Without audio we just visually pulse via activeWordIndex.
        setActiveWordIndex(index);
        window.setTimeout(() => setActiveWordIndex(-1), 600);
        return;
      }

      const entry = ts[Math.min(index, ts.length - 1)];
      if (!entry) return;

      audio.currentTime = entry.start;
      audio.playbackRate = speedRef.current;
      audio.play().catch(() => undefined);
      setActiveWordIndex(index);
      setIsPlaying(true);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(tick);

      // Stop after this single word ends.
      const stopAfterMs = ((entry.end - entry.start) / speedRef.current) * 1000 + 80;
      window.setTimeout(() => {
        if (audioElRef.current) audioElRef.current.pause();
        setIsPlaying(false);
        setActiveWordIndex(-1);
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      }, stopAfterMs);
    },
    [tick],
  );

  const setSpeed = useCallback((s: KaraokeSpeed) => {
    setSpeedState(s);
  }, []);

  return {
    words,
    activeWordIndex,
    playedWordIndexes,
    isPlaying,
    isLoading,
    hasAudio,
    speed,
    play,
    pause,
    stop,
    setSpeed,
    playWord,
  };
}
