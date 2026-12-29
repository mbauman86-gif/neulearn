/**
 * Short, soft sound effects made with Web Audio, so there are no files to load. Every
 * call fails silently: an effect is a nicety and must never block the child.
 *
 * Effects stay quiet while Ari talks. The sound button on home mutes effects only,
 * because narration is how a pre-reader finds the way.
 */
import type { PlaceSubject } from "@shared/places";

const MUTE_KEY = "neulearn.effectsMuted";
const VOLUME = 0.09;

let context: AudioContext | null = null;
let talking = false;

export function setAriTalking(value: boolean): void {
  talking = value;
}

export function effectsMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setEffectsMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Storage blocked: the choice simply does not outlive this screen.
  }
}

// [frequency in Hz, start in seconds, length in seconds]
type Note = [number, number, number];

function playNotes(notes: Note[], wave: OscillatorType = "sine", volume = VOLUME): void {
  if (talking || effectsMuted()) return;
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
    const now = context.currentTime;
    for (const [frequency, start, length] of notes) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.type = wave;
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(volume, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
      tone.connect(gain).connect(context.destination);
      tone.start(now + start);
      tone.stop(now + start + length + 0.05);
    }
  } catch {
    // No audio on this device. The pictures still carry the moment.
  }
}

const PLACE_NOTES: Record<PlaceSubject | "DEVOTIONAL", [Note[], OscillatorType]> = {
  MATH: [[[392, 0, 0.16], [494, 0.1, 0.16], [587, 0.2, 0.22]], "triangle"],
  READING: [[[523, 0, 0.3], [440, 0.16, 0.36]], "sine"],
  CHARACTER: [[[440, 0, 0.28], [659, 0.14, 0.4]], "sine"],
  SCIENCE: [[[330, 0, 0.12], [494, 0.09, 0.12], [740, 0.18, 0.2]], "sine"],
  DEVOTIONAL: [[[349, 0, 0.5], [523, 0.25, 0.7]], "sine"],
};

export const playSound = {
  pop: () => playNotes([[620, 0, 0.09]], "triangle"),
  /** Counting: each object is one step higher. */
  count: (n: number) => playNotes([[330 * 2 ** (Math.min(n, 20) / 12), 0, 0.16]], "triangle"),
  right: () => playNotes([[659, 0, 0.14], [784, 0.1, 0.14], [1047, 0.2, 0.3]]),
  tryAgain: () => playNotes([[294, 0, 0.32]], "sine", VOLUME * 0.8),
  finish: () => playNotes([[523, 0, 0.18], [659, 0.14, 0.18], [784, 0.28, 0.18], [1047, 0.42, 0.5]], "triangle"),
  chest: () => playNotes([[392, 0, 0.12], [523, 0.1, 0.12], [784, 0.24, 0.45]], "triangle"),
  sparkle: () => playNotes([[1175, 0, 0.12], [1568, 0.08, 0.2]]),
  place: (subject: PlaceSubject | "DEVOTIONAL") => playNotes(...PLACE_NOTES[subject]),
};
