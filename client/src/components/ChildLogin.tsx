/**
 * ChildLogin — Tier 0 tap-your-avatar + PIN-pad login (ARCHITECTURE.md §5.2,
 * BUILD-PLAN.md Slice 1). Replaces the old typed-username field: a pre-reader
 * cannot type their username, so the flow is now two taps-only steps —
 *
 *   1. Tap your avatar (resolves to a username from the device roster cache)
 *   2. Tap your PIN on a number pad (no keyboard, no <input>)
 *
 * The server contract is unchanged — this still calls POST /api/auth/child/login
 * with { username, pin }; only how the client gets those two values changed.
 */
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Delete } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/lib/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useCurrentTheme } from "@/lib/gospelThemes";
import { useNarration } from "@/lib/useNarration";
import { readDeviceRoster, type DeviceRosterEntry } from "@/lib/deviceRoster";
import { AvatarRenderer } from "./AvatarRenderer";
import { defaultAvatarTraits } from "@shared/schema";
import NeuLearnLogo from "./NeuLearnLogo";
import ThemeInfoBubble from "./ThemeInfoBubble";
import {
  TAP_YOUR_PICTURE,
  tapYourNumbersPrompt,
  WRONG_PIN_PROMPT,
  EMPTY_ROSTER_MESSAGE,
} from "@/lib/childCopy";

const PIN_LENGTH = 4;

export default function ChildLogin() {
  const [, setLocation] = useLocation();
  const [roster, setRoster] = useState<DeviceRosterEntry[]>([]);
  const [rosterLoaded, setRosterLoaded] = useState(false);
  const [selected, setSelected] = useState<DeviceRosterEntry | null>(null);
  const [pin, setPin] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const { loginChild } = useAuth();
  const { toast } = useToast();
  const currentTheme = useCurrentTheme();
  const { speak } = useNarration();

  useEffect(() => {
    setRoster(readDeviceRoster());
    setRosterLoaded(true);
  }, []);

  // Pre-readers need to hear the prompt whether there's a roster to tap or not —
  // the empty-roster message is the only thing standing between them and a dead
  // silent screen.
  useEffect(() => {
    if (!rosterLoaded || selected) return;
    const message = roster.length === 0 ? EMPTY_ROSTER_MESSAGE : TAP_YOUR_PICTURE;
    const t = window.setTimeout(() => speak(message), 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterLoaded, roster.length, selected]);

  async function submitPin(fullPin: string) {
    if (!selected) return;
    setIsLoading(true);
    try {
      await loginChild(selected.username, fullPin);
      // No success toast here: the Today screen speaks its own greeting on arrival, and
      // a toast landing on top of the Today cards (it covered the fourth card) is the
      // opposite of welcoming for a pre-reader. Just go.
      setLocation("/v2/child/today");
    } catch (error: any) {
      toast({
        title: "Oops!",
        description: error.message || "Wrong PIN. Try again!",
        variant: "destructive",
      });
      speak(WRONG_PIN_PROMPT);
      setPin([]);
    } finally {
      setIsLoading(false);
    }
  }

  function handleAvatarTap(entry: DeviceRosterEntry) {
    setSelected(entry);
    setPin([]);
    speak(tapYourNumbersPrompt(entry.name));
  }

  function handleDigitTap(digit: string) {
    if (isLoading || pin.length >= PIN_LENGTH) return;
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
    <div
      className="min-h-screen flex flex-col items-center justify-center p-4 font-child relative"
      style={{
        backgroundImage: `url(${currentTheme.imageUrl})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      <div className="absolute inset-0 bg-black/30" />
      <div className="relative z-10 flex flex-col items-center w-full">
        <div className="mb-6">
          <NeuLearnLogo size="lg" variant="horizontal" />
        </div>
        <Card className="w-full max-w-lg shadow-xl border-2 border-white/20 bg-white/95 dark:bg-black/90 backdrop-blur-sm">
          <CardHeader className="text-center">
            <CardTitle className="text-4xl font-bold text-[var(--neulearn-text-primary)]">
              {selected ? `Hi ${selected.name}!` : "Tap Your Picture!"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!selected ? (
              <AvatarPicker roster={roster} onTap={handleAvatarTap} />
            ) : (
              <PinPad
                pin={pin}
                onDigit={handleDigitTap}
                onBackspace={handleBackspace}
                onNotYou={handleNotYou}
                disabled={isLoading}
              />
            )}
            <div className="text-center mt-6">
              <Link href="/parent/login">
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground hover:underline text-sm"
                  data-testid="button-switch-to-parent"
                >
                  Parent Login
                </button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
      <ThemeInfoBubble theme={currentTheme} />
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
        className="text-center text-lg text-muted-foreground py-8"
        data-testid="text-no-roster"
      >
        {EMPTY_ROSTER_MESSAGE}
      </p>
    );
  }

  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-3 gap-4 justify-items-center"
      data-testid="avatar-picker"
    >
      {roster.map((entry) => (
        <button
          key={entry.id}
          type="button"
          onClick={() => onTap(entry)}
          className="flex flex-col items-center gap-2 p-3 rounded-3xl hover:bg-black/5 active:scale-95 transition-transform"
          data-testid={`button-avatar-${entry.id}`}
        >
          <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-white shadow-lg bg-white">
            <AvatarRenderer traits={entry.avatarTraits ?? defaultAvatarTraits} size={96} />
          </div>
          <span className="text-lg font-semibold">{entry.name}</span>
        </button>
      ))}
    </div>
  );
}

function PinPad({
  pin,
  onDigit,
  onBackspace,
  onNotYou,
  disabled,
}: {
  pin: ReadonlyArray<string>;
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onNotYou: () => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-6" data-testid="child-login-pin-pad">
      <div className="flex gap-3 justify-center" aria-hidden>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <div
            key={i}
            className={`w-6 h-6 rounded-full border-2 border-primary ${
              i < pin.length ? "bg-primary" : "bg-transparent"
            }`}
          />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => onDigit(digit)}
            disabled={disabled}
            className="w-20 h-20 rounded-2xl bg-white border-2 border-black/10 text-3xl font-bold shadow-sm hover:bg-black/5 active:scale-95 transition-transform disabled:opacity-50"
            data-testid={`button-pin-digit-${digit}`}
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          onClick={onNotYou}
          disabled={disabled}
          className="w-20 h-20 rounded-2xl bg-white/60 border-2 border-black/10 text-sm font-semibold shadow-sm hover:bg-black/5 disabled:opacity-50"
          data-testid="button-pin-not-you"
        >
          Not me
        </button>
        <button
          type="button"
          onClick={() => onDigit("0")}
          disabled={disabled}
          className="w-20 h-20 rounded-2xl bg-white border-2 border-black/10 text-3xl font-bold shadow-sm hover:bg-black/5 active:scale-95 transition-transform disabled:opacity-50"
          data-testid="button-pin-digit-0"
        >
          0
        </button>
        <button
          type="button"
          onClick={onBackspace}
          disabled={disabled}
          className="w-20 h-20 rounded-2xl bg-white/60 border-2 border-black/10 shadow-sm hover:bg-black/5 active:scale-95 transition-transform flex items-center justify-center disabled:opacity-50"
          aria-label="Erase last number"
          data-testid="button-pin-backspace"
        >
          <Delete size={28} />
        </button>
      </div>
    </div>
  );
}
