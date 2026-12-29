/**
 * ChildLogin — Tier 0 tap-your-avatar + PIN-pad login (ARCHITECTURE.md §5.2,
 * BUILD-PLAN.md Slice 1), on Ari's beach. A pre-reader cannot type their username, so
 * the flow is two taps-only steps:
 *
 *   1. Tap your avatar (resolves to a username from the device roster cache)
 *   2. Tap your PIN on a number pad (no keyboard, no <input>)
 *
 * The server contract is unchanged — this still calls POST /api/auth/child/login
 * with { username, pin }; only how the client gets those two values changed.
 *
 * Browsers may block sound before the first touch, so Ari is a big speaker button and
 * the narration provider replays a blocked line on the first tap anywhere.
 */
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft, Delete, Lock, Users, Volume2 } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import { readDeviceRoster, type DeviceRosterEntry } from "@/lib/deviceRoster";
import { AvatarRenderer } from "./AvatarRenderer";
import { AriCub } from "./v2/primitives/AriCub";
import { SeaBackdrop } from "./v2/World/Seascape";
import { defaultAvatarTraits } from "@shared/schema";
import {
  TAP_YOUR_PICTURE,
  tapYourNumbersPrompt,
  WRONG_PIN_PROMPT,
  EMPTY_ROSTER_MESSAGE,
} from "@/lib/childCopy";

const PIN_LENGTH = 4;

// Each child gets their own color, so the right face is easy to find again.
const AVATAR_RINGS = ["border-kp-sun", "border-kp-coral", "border-kp-leaf", "border-kp-berry", "border-kp-ocean-mid"];

const PIN_ROWS: Array<{ digits: string[]; tone: string }> = [
  { digits: ["1", "2", "3"], tone: "bg-kp-sun border-kp-sun-deep" },
  { digits: ["4", "5", "6"], tone: "bg-kp-coral border-kp-coral-deep" },
  { digits: ["7", "8", "9"], tone: "bg-kp-leaf border-kp-leaf-mid" },
];

export default function ChildLogin() {
  const [, setLocation] = useLocation();
  const [roster] = useState<DeviceRosterEntry[]>(readDeviceRoster);
  const [selected, setSelected] = useState<DeviceRosterEntry | null>(null);
  const [pin, setPin] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [misses, setMisses] = useState(0);
  const { loginChild } = useAuth();
  const { speak, isTalking } = useNarration();

  const pickPrompt = roster.length === 0 ? EMPTY_ROSTER_MESSAGE : TAP_YOUR_PICTURE;
  const prompt = selected ? tapYourNumbersPrompt(selected.name) : pickPrompt;

  // Pre-readers need to hear the prompt whether there's a roster to tap or not —
  // the empty-roster message is the only thing standing between them and a dead
  // silent screen.
  useEffect(() => {
    if (selected) return;
    const t = window.setTimeout(() => speak(pickPrompt), 400);
    return () => window.clearTimeout(t);
  }, [pickPrompt, selected, speak]);

  async function submitPin(fullPin: string) {
    if (!selected) return;
    setIsLoading(true);
    try {
      await loginChild(selected.username, fullPin);
      // No success toast here: the island speaks its own greeting on arrival. Just go.
      setLocation("/v2/child/today");
    } catch {
      // A small wiggle and a kind line. No red, no words to read.
      setMisses((n) => n + 1);
      playSound.tryAgain();
      speak(WRONG_PIN_PROMPT);
      setPin([]);
    } finally {
      setIsLoading(false);
    }
  }

  function handleAvatarTap(entry: DeviceRosterEntry) {
    playSound.pop();
    setSelected(entry);
    setPin([]);
    setMisses(0);
    speak(tapYourNumbersPrompt(entry.name));
  }

  function handleDigitTap(digit: string) {
    if (isLoading || pin.length >= PIN_LENGTH) return;
    playSound.pop();
    const next = [...pin, digit];
    setPin(next);
    if (next.length === PIN_LENGTH) {
      submitPin(next.join(""));
    }
  }

  function handleBackspace() {
    if (isLoading) return;
    setPin((p) => p.slice(0, -1));
  }

  function handleNotYou() {
    setSelected(null);
    setPin([]);
  }

  return (
    <div className="kp-root relative min-h-[100dvh] overflow-hidden font-kp text-kp-ink">
      <SeaBackdrop />
      <div className="relative z-10 flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-4 pb-20 pt-5">
        <button
          type="button"
          onClick={() => speak(prompt, "replay")}
          aria-label="Hear Ari"
          className="flex items-center gap-3 text-left transition-transform active:scale-95"
          data-testid="button-login-ari"
        >
          <AriCub
            mood={isTalking ? "talk" : "wave"}
            className={selected ? "w-24 h-24 sm:w-28 sm:h-28" : "w-40 h-40 sm:w-56 sm:h-56"}
          />
          <span className="flex items-center gap-3 rounded-[28px] rounded-bl-md bg-kp-cream px-5 py-3 text-[24px] sm:text-[32px] font-extrabold leading-tight shadow-lg">
            {selected ? `Hi ${selected.name}!` : roster.length ? TAP_YOUR_PICTURE : "Hello!"}
            <span className="flex w-12 h-12 shrink-0 items-center justify-center rounded-full bg-kp-ocean-deep text-white">
              <Volume2 size={26} strokeWidth={2.6} aria-hidden />
            </span>
          </span>
        </button>

        {!selected ? (
          <AvatarPicker roster={roster} onTap={handleAvatarTap} />
        ) : (
          <PinPad
            key={misses}
            wiggle={misses > 0}
            pin={pin}
            onDigit={handleDigitTap}
            onBackspace={handleBackspace}
            onNotYou={handleNotYou}
            disabled={isLoading}
          />
        )}
      </div>

      <Link href="/parent/login">
        <button
          type="button"
          className="absolute bottom-4 left-1/2 z-10 flex min-h-[48px] -translate-x-1/2 items-center gap-2 rounded-full bg-kp-cream/90 px-5 text-[16px] font-semibold text-kp-ink shadow"
          data-testid="button-switch-to-parent"
        >
          <Lock size={18} strokeWidth={2.6} aria-hidden />
          Parent Login
        </button>
      </Link>
    </div>
  );
}

function AvatarPicker({
  roster,
  onTap,
}: {
  roster: ReadonlyArray<DeviceRosterEntry>;
  onTap: (entry: DeviceRosterEntry) => void;
}) {
  if (roster.length === 0) {
    return (
      <p
        className="max-w-md rounded-[28px] bg-kp-cream px-6 py-5 text-center text-[22px] font-extrabold leading-snug shadow-lg"
        data-testid="text-no-roster"
      >
        {EMPTY_ROSTER_MESSAGE}
      </p>
    );
  }

  return (
    <div className="flex max-w-4xl flex-wrap justify-center gap-x-8 gap-y-5" data-testid="avatar-picker">
      {roster.map((entry, i) => (
        <button
          key={entry.id}
          type="button"
          onClick={() => onTap(entry)}
          className="flex flex-col items-center transition-transform active:scale-95"
          data-testid={`button-avatar-${entry.id}`}
        >
          <span
            className={`block h-36 w-36 overflow-hidden rounded-full border-[8px] bg-kp-cream shadow-xl ${AVATAR_RINGS[i % AVATAR_RINGS.length]}`}
          >
            <AvatarRenderer traits={entry.avatarTraits ?? defaultAvatarTraits} size={128} />
          </span>
          <span className="-mt-4 rounded-full bg-kp-cream px-5 py-1 text-[24px] font-extrabold shadow-md">{entry.name}</span>
        </button>
      ))}
    </div>
  );
}

function PawDot({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={`h-12 w-12 ${filled ? "fill-kp-mane-deep" : "fill-kp-sand-deep"}`} aria-hidden>
      <g className={filled ? "kp-from-middle animate-kp-pop" : undefined}>
        <ellipse cx="24" cy="32" rx="11" ry="9" />
        <circle cx="9.5" cy="21" r="5" />
        <circle cx="18.5" cy="13" r="5.4" />
        <circle cx="29.5" cy="13" r="5.4" />
        <circle cx="38.5" cy="21" r="5" />
      </g>
    </svg>
  );
}

const KEY = "flex h-[88px] w-[88px] items-center justify-center rounded-[28px] border-b-[7px] font-kp-learn text-[44px] font-bold leading-none text-kp-ink shadow-md transition-transform active:translate-y-1 active:border-b-2 disabled:opacity-60";

function PinPad({
  pin,
  wiggle,
  onDigit,
  onBackspace,
  onNotYou,
  disabled,
}: {
  pin: ReadonlyArray<string>;
  wiggle: boolean;
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onNotYou: () => void;
  disabled: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center gap-3 rounded-[40px] bg-kp-cream/95 px-6 pb-6 pt-4 shadow-xl ${wiggle ? "animate-kp-wiggle" : ""}`}
      data-testid="child-login-pin-pad"
    >
      <div className="flex justify-center gap-3" aria-hidden>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <PawDot key={i} filled={i < pin.length} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-4">
        {PIN_ROWS.flatMap(({ digits, tone }) =>
          digits.map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => onDigit(digit)}
              disabled={disabled}
              className={`${KEY} ${tone}`}
              data-testid={`button-pin-digit-${digit}`}
            >
              {digit}
            </button>
          )),
        )}
        <button
          type="button"
          onClick={onNotYou}
          disabled={disabled}
          className={`${KEY} border-kp-sand-deep bg-kp-sand`}
          aria-label="Not me. Go back to the faces"
          data-testid="button-pin-not-you"
        >
          <ArrowLeft size={30} strokeWidth={3} aria-hidden />
          <Users size={34} strokeWidth={2.6} aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => onDigit("0")}
          disabled={disabled}
          className={`${KEY} border-kp-ocean-mid bg-kp-ocean`}
          data-testid="button-pin-digit-0"
        >
          0
        </button>
        <button
          type="button"
          onClick={onBackspace}
          disabled={disabled}
          className={`${KEY} border-kp-sand-deep bg-kp-sand`}
          aria-label="Erase last number"
          data-testid="button-pin-backspace"
        >
          <Delete size={36} strokeWidth={2.6} aria-hidden />
        </button>
      </div>
    </div>
  );
}
