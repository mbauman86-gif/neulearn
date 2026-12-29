/** Quiet Hill: today's devotional, read aloud. Not scored, earns nothing, and only here
 * when the parent chose a faith mode. */
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Volume2 } from "lucide-react";
import type { Devotional } from "@shared/schema";
import { useNarration } from "@/lib/useNarration";
import { HOME_LOAD_FAILED, QUIET_HILL_NAME } from "@/lib/childCopy";
import { KidButton } from "../primitives/KidButton";
import { Picture } from "../art/Pictures";

export function QuietHillPanel({ childId, onClose }: { childId: string; onClose: (heard: boolean) => void }) {
  const { speakSequence, speak } = useNarration();
  const { data, isError, refetch } = useQuery<Devotional>({ queryKey: ["/api/children", childId, "devotional"] });

  const lines = data ? [data.title, data.scriptureText, data.explanation, data.reflection] : [];
  useEffect(() => {
    if (data) void speakSequence(lines);
    // Speak once when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.id]);
  useEffect(() => {
    if (isError) speak(HOME_LOAD_FAILED);
  }, [isError, speak]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-kp-ink/45 p-4 animate-kp-fade"
      role="dialog"
      aria-modal="true"
      aria-label={QUIET_HILL_NAME}
      data-testid="v2-quiet-hill-panel"
    >
      <div className="w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-[44px] border-b-[10px] border-nl-faith bg-kp-cream p-7 shadow-2xl flex flex-col items-center gap-4 text-center">
        <div className="w-28 h-28"><Picture name="lantern" /></div>
        {data ? (
          <>
            <h2 className="font-kp font-extrabold text-[30px] leading-tight text-kp-ink">{data.title}</h2>
            <p className="font-kp-learn text-[22px] leading-snug text-kp-ink">{data.scriptureText}</p>
            <p className="font-kp-learn text-[20px] leading-snug text-kp-ink">{data.reflection}</p>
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
