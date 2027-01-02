import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Compass, Flag, Lightbulb, Pin, Rocket, Sparkles, Undo2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { readSeenNudge, saveSeenNudge } from "@/lib/playMemory";
import { COMPETITION_LEVELS, type CompetitionLevel, type MotivationStyle } from "@shared/play";
import type { PathChange } from "@shared/schema";

interface AdaptationView {
  summaryLines: string[];
  changes: PathChange[];
  state: {
    difficultyNudge: number;
    supportLevel: number;
    preferredModality: string | null;
    subjectOrderBias: string[];
    dayLength: string;
    pinned: boolean;
    motivationStyle: MotivationStyle | null;
    competitionLevel: CompetitionLevel;
  };
}

interface PlaySummary {
  chosen: { line: string };
  racingAhead: Array<{ subject: string; line: string }>;
  stuck: { latestLessonId: string; line: string } | null;
}

const COMPETITION_COPY: Record<CompetitionLevel, { label: string; help: string }> = {
  off: { label: "Off", help: "No challenges. Treasures still come from finishing activities." },
  low: { label: "A little", help: "A beat your own best game is there to choose, with an offer at most once a day." },
  high: { label: "Lots", help: "A bigger flag, and Ari may offer a game after an activity, at most 3 times a day." },
};

// "How NeuLearn is adapting" card for one child on the parent dashboard
// (v1-plan.md acceptance checks 1, 5). Plain words only, no mind-type labels.
// First what the child chose, is racing ahead in and may be stuck on, then what
// NeuLearn changed, then the parent's say over challenges.
export default function AdaptationCard({ childId, childName }: { childId: string; childName: string }) {
  const base = ["/api/parent/children", childId];
  const queryKey = [...base, "adaptation"];

  const { data, isLoading } = useQuery<AdaptationView>({ queryKey });
  const { data: play } = useQuery<PlaySummary>({ queryKey: [...base, "play-summary"] });
  // "Got it" hides the nudge on this browser until there is a newer lesson on the skill.
  const [seenNudge, setSeenNudge] = useState(() => readSeenNudge(childId));

  const undoMutation = useMutation({
    mutationFn: async (changeId: string) => {
      await apiRequest("POST", `/api/parent/children/${childId}/adaptation/${changeId}/undo`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const pinMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", `/api/parent/children/${childId}/adaptation/pin`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const competitionMutation = useMutation({
    mutationFn: async (level: CompetitionLevel) => {
      await apiRequest("PATCH", `/api/parent/children/${childId}/competition`, { level });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  // The latest change that has not already been undone, the one Undo acts on.
  const latestActiveChange = data?.changes?.find((c) => !c.undone);
  const competition =
    (competitionMutation.isPending ? competitionMutation.variables : undefined) ?? data?.state?.competitionLevel ?? "low";
  const stuck = play?.stuck && play.stuck.latestLessonId !== seenNudge ? play.stuck : null;

  return (
    <Card data-testid={`adaptation-card-${childId}`}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          How NeuLearn is adapting for {childName}
        </CardTitle>
        <label className="flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2">
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <Pin className="w-3 h-3" /> Pin
          </span>
          <Switch
            checked={!!data?.state?.pinned}
            onCheckedChange={() => pinMutation.mutate()}
            disabled={pinMutation.isPending || !data}
            data-testid={"adaptation-pin-" + childId}
            aria-label="Pin the current setup so NeuLearn makes no automatic changes"
            aria-describedby={"adaptation-pin-help-" + childId}
          />
        </label>
      </CardHeader>
      <CardContent className="space-y-4">
        <p id={"adaptation-pin-help-" + childId} className="text-sm leading-snug" data-testid={"adaptation-pin-help-" + childId}>
          <span className="font-medium">Pin:</span> turn on to keep this setup and stop automatic changes. Turn off to let NeuLearn adjust lessons again.
        </p>
        {play && (
          <section className="space-y-2" data-testid={`play-summary-${childId}`}>
            <div className="flex gap-2 text-sm leading-snug" data-testid={`play-chosen-${childId}`}>
              <Compass className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden />
              <div>
                <p className="text-xs text-muted-foreground">What {childName} chose (last 7 days)</p>
                <p>{play.chosen.line}</p>
              </div>
            </div>
            {play.racingAhead.map((area) => (
              <p
                key={area.subject}
                className="flex gap-2 text-sm leading-snug"
                data-testid={`play-racing-${childId}-${area.subject.toLowerCase()}`}
              >
                <Rocket className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden />
                {area.line}
              </p>
            ))}
            {stuck && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30" data-testid={`play-stuck-${childId}`}>
                <p className="flex gap-2 text-sm leading-snug">
                  <Lightbulb className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" aria-hidden />
                  {stuck.line}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 ml-6"
                  onClick={() => {
                    saveSeenNudge(childId, stuck.latestLessonId);
                    setSeenNudge(stuck.latestLessonId);
                  }}
                  data-testid={`play-stuck-dismiss-${childId}`}
                >
                  Got it
                </Button>
              </div>
            )}
          </section>
        )}

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : (
          <>
            <section className="border-t pt-3">
              <p className="text-xs text-muted-foreground mb-2">What NeuLearn changed</p>
              {data?.state?.pinned && (
                <p className="text-xs text-muted-foreground mb-2">
                  Pinned. NeuLearn will keep this setup and make no automatic changes.
                </p>
              )}
              <ul className="space-y-2">
                {(data?.summaryLines ?? []).map((line, i) => (
                  <li key={i} className="text-sm leading-snug" data-testid={`adaptation-line-${childId}-${i}`}>
                    {line}
                  </li>
                ))}
              </ul>
              {latestActiveChange ? (
                <div className="mt-3 space-y-2">
                  <p id={"adaptation-undo-help-" + childId} className="text-sm leading-snug" data-testid={"adaptation-undo-help-" + childId}>
                    <span className="font-medium">Undo</span> restores the previous setting by reversing this change: "{data?.summaryLines[data.changes.indexOf(latestActiveChange)] ?? latestActiveChange.summary}" Lessons and progress stay as they are.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-[44px]"
                    onClick={() => undoMutation.mutate(latestActiveChange.id)}
                    disabled={undoMutation.isPending}
                    aria-describedby={"adaptation-undo-help-" + childId}
                    data-testid={"adaptation-undo-" + childId}
                  >
                    <Undo2 className="w-3 h-3 mr-1" />
                    Undo latest change
                  </Button>
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground" data-testid={"adaptation-undo-help-" + childId}>
                  Undo: there are no changes to undo right now. When NeuLearn changes something, Undo will put back the previous setting.
                </p>
              )}
            </section>

            <section className="border-t pt-3 text-sm leading-snug" data-testid={"adaptation-fresh-help-" + childId}>
              <span className="font-medium">Need a fresh set of activities?</span> After {childName} finishes all of today's activities, go to My Children and tap View as Child. At the bottom of {childName}'s island, tap "Make a fresh set for today". {childName} can also tap a place on the island to find something new.
            </section>

            <section className="border-t pt-3" data-testid={`competition-${childId}`} data-level={competition}>
              <p id={`competition-label-${childId}`} className="flex items-center gap-2 text-sm font-medium">
                <Flag className="w-4 h-4 text-primary" aria-hidden />
                Friendly challenges
              </p>
              <div role="radiogroup" aria-labelledby={`competition-label-${childId}`} className="mt-2 grid grid-cols-3 gap-1 rounded-md bg-muted p-1">
                {COMPETITION_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={competition === level}
                    disabled={competitionMutation.isPending}
                    onClick={() => competitionMutation.mutate(level)}
                    className={`rounded px-2 py-1.5 text-sm transition-colors ${
                      competition === level ? "bg-background font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"
                    }`}
                    data-testid={`competition-${level}-${childId}`}
                  >
                    {COMPETITION_COPY[level].label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{COMPETITION_COPY[competition].help}</p>
              {competitionMutation.isError && (
                <p className="mt-1 text-xs text-destructive">That did not save. Please try again.</p>
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
