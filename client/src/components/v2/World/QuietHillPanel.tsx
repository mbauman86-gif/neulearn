/** Quiet Hill: today's verse, read aloud, and a gentle tap activity. Not scored, earns
 * nothing, and only here when the parent chose a faith mode. */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Volume2 } from "lucide-react";
import type { QuietHillDay } from "@shared/quietHill";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import { HOME_LOAD_FAILED, QUIET_HILL_NAME } from "@/lib/childCopy";
import { KidButton } from "../primitives/KidButton";
import { Picture } from "../art/Pictures";

export function QuietHillPanel({ childId, onClose }: { childId: string; onClose: (heard: boolean) => void }) {
  const { speakSequence, speak } = useNarration();
  const { data, isError, refetch } = useQuery<QuietHillDay>({ queryKey: ["/api/world", childId, "quiet-hill"] });
  const [lit, setLit] = useState<number[]>([]);

  const lines = data ? [data.title, data.scriptureText, data.explanation, data.reflection, data.activity.prompt] : [];
  useEffect(() => {
    if (data) void speakSequence(lines);
    // Speak once when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.key]);
  useEffect(() => {
    if (isError) speak(HOME_LOAD_FAILED);
  }, [isError, speak]);

  const taps = data?.activity.taps ?? [];
  const allLit = taps.length > 0 && lit.length === taps.length;
  const tap = (i: number) => {
    if (!data) return;
    playSound.place("DEVOTIONAL");
    if (lit.includes(i)) {
      speak(taps[i], "replay");
      return;
    }
    const next = [...lit, i];
    setLit(next);
    if (next.length === taps.length && data.prayerPrompt) void speakSequence([taps[i], data.prayerPrompt]);
    else speak(taps[i]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-kp-ink/45 p-3 sm:p-4 animate-kp-fade"
      role="dialog"
      aria-modal="true"
      aria-label={QUIET_HILL_NAME}
      data-testid="v2-quiet-hill-panel"
      data-source={data?.source}
    >
      <div className="w-full max-w-xl max-h-[96dvh] overflow-y-auto rounded-[44px] border-b-[10px] border-nl-faith bg-kp-cream px-5 py-6 sm:p-7 shadow-2xl flex flex-col items-center gap-3 text-center">
        <div className={`w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-full p-2 transition-colors ${allLit ? "bg-kp-sun-light" : ""}`}><Picture name="lantern" /></div>
        {data ? (
          <>
            <h2 className="font-kp font-extrabold text-[28px] leading-tight text-kp-ink">{data.title}</h2>
            <p className="font-kp-learn text-[22px] leading-snug text-kp-ink">{data.scriptureText}</p>
            <p className="font-kp font-extrabold text-[20px] text-kp-ink/80">{data.scriptureReference}</p>
            <div className="flex justify-center gap-3 sm:gap-5 py-1" data-testid="v2-quiet-hill-activity" data-lit={lit.length}>
              {taps.map((line, i) => {
                const on = lit.includes(i);
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => tap(i)}
                    aria-label={line}
                    aria-pressed={on}
                    className={`w-[84px] h-[84px] sm:w-24 sm:h-24 rounded-[28px] border-b-[6px] p-3 shadow-md transition-transform active:translate-y-1 ${on ? "bg-kp-sun border-kp-sun-deep animate-kp-pop" : "bg-kp-sand border-kp-sand-deep"}`}
                    data-testid={`v2-quiet-hill-tap-${i}`}
                  >
                    <span className={`block h-full w-full ${on ? "" : "opacity-60"}`}><Picture name={data.activity.picture} /></span>
                  </button>
                );
              })}
            </div>
            <p className="min-h-[28px] font-kp font-extrabold text-[20px] leading-snug text-kp-ink">
              {lit.length ? taps[lit[lit.length - 1]] : data.activity.prompt}
            </p>
          </>
        ) : (
          <p className="font-kp font-extrabold text-[24px] text-kp-ink">{isError ? "Let's try again." : "One moment."}</p>
        )}
        <div className="flex gap-5 pt-1">
          {isError ? (
            <KidButton label="Try again" tone="sun" size="huge" onClick={() => void refetch()}>
              <Volume2 size={40} aria-hidden />
            </KidButton>
          ) : (
            <KidButton label="Hear it again" tone="speaker" size="large" disabled={!data} onClick={() => void speakSequence(lines, { mode: "replay" })}>
              <Volume2 size={36} strokeWidth={2.6} aria-hidden />
            </KidButton>
          )}
          <KidButton label="Back to the island" tone="go" size="large" onClick={() => onClose(!!data)} data-testid="v2-quiet-hill-done">
            <ArrowRight size={40} strokeWidth={3} aria-hidden />
          </KidButton>
        </div>
      </div>
    </div>
  );
}
