import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { apiRequest } from "@/lib/queryClient";
import { CHEERS } from "@shared/sibling";

type Side = {
  childId: string;
  name: string;
  played: boolean;
  score: number | null;
  best: number | null;
  byParent: boolean;
  cheer: string | null;
  activities: number | null;
};

type HistoryItem = {
  id: string;
  kind: "race" | "team";
  status: string;
  createdAt: string;
  startedBy: string;
  startedByParent: boolean;
  sides: Side[];
  team: null | { goal: number; total: number };
  result: string;
};

type Pair = {
  childA: { id: string; name: string; competition: string };
  childB: { id: string; name: string; competition: string };
  enabled: boolean;
  history: HistoryItem[];
};

const cheerLabel = (id: string | null) => CHEERS.find((c) => c.id === id)?.label ?? null;
const levelWord = (l: string) => (l === "off" ? "Off" : l === "high" ? "Lots" : "A little");
const dateWord = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function sideLine(s: Side, kind: "race" | "team"): string {
  if (kind === "team") {
    const n = s.activities ?? 0;
    return s.name + ": " + n + (n === 1 ? " activity" : " activities");
  }
  if (!s.played) return s.name + ": not played yet";
  return s.name + ": " + s.score + " right on the first try, own best before was " + s.best + (s.byParent ? " (played while a parent was viewing)" : "");
}

/** Parent card: turn sibling challenges on or off for each pair, and see an honest history. */
export default function SiblingChallengesCard() {
  const queryClient = useQueryClient();
  const key = ["/api/parent/sibling-challenges"];
  const { data, isLoading } = useQuery<{ pairs: Pair[]; childCount: number }>({ queryKey: key });
  const toggle = useMutation({
    mutationFn: async (v: { childAId: string; childBId: string; enabled: boolean }) => {
      await apiRequest("PATCH", "/api/parent/sibling-challenges/pair", v);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });

  if (isLoading || !data) return null;

  return (
    <Card data-testid="sibling-challenges-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Users className="w-5 h-5 text-primary" aria-hidden />
          Sibling challenges
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Friendly challenges between your own children. Each child plays their own level, and a race compares each child with their own best.
          Challenges with children from other families stay off.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        {data.pairs.length === 0 && (
          <p className="text-sm text-muted-foreground" data-testid="sibling-needs-two">Add a second child to turn on sibling challenges.</p>
        )}
        {data.pairs.map((pair) => {
          const id = pair.childA.id + "-" + pair.childB.id;
          const offKids = [pair.childA, pair.childB].filter((c) => c.competition === "off").map((c) => c.name);
          return (
            <section key={id} className="space-y-2" data-testid={"sibling-pair-" + id} data-enabled={pair.enabled}>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={"sibling-switch-" + id} className="text-sm font-medium">
                  {pair.childA.name} and {pair.childB.name}
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{pair.enabled ? "On" : "Off"}</span>
                  <Switch
                    id={"sibling-switch-" + id}
                    checked={pair.enabled}
                    disabled={toggle.isPending}
                    onCheckedChange={(enabled) => toggle.mutate({ childAId: pair.childA.id, childBId: pair.childB.id, enabled })}
                    data-testid={"sibling-switch-" + id}
                  />
                </div>
              </div>
              {pair.enabled && offKids.length > 0 && (
                <p className="text-xs text-amber-700" data-testid={"sibling-off-note-" + id}>
                  Hidden for now because friendly challenges are set to Off for {offKids.join(" and ")}.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Friendly challenges setting: {pair.childA.name} {levelWord(pair.childA.competition)}, {pair.childB.name} {levelWord(pair.childB.competition)}.
              </p>
              {toggle.isError && <p className="text-xs text-destructive">That did not save. Please try again.</p>}
              <div className="border-t pt-2">
                <p className="text-xs text-muted-foreground mb-1">Challenge history</p>
                {pair.history.length === 0 ? (
                  <p className="text-sm" data-testid={"sibling-history-empty-" + id}>No sibling challenges yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {pair.history.map((h) => (
                      <li key={h.id} className="rounded-md border p-2 text-sm leading-snug" data-testid={"sibling-history-" + h.id}>
                        <p className="font-medium">
                          {dateWord(h.createdAt)}: {h.kind === "team" ? "Team challenge" : "Race"}, started by {h.startedBy}
                          {h.startedByParent ? " (while a parent was viewing)" : ""}
                        </p>
                        {h.sides.map((s) => (
                          <p key={s.childId}>
                            {sideLine(s, h.kind)}
                            {cheerLabel(s.cheer) ? ". Sent a cheer: " + cheerLabel(s.cheer) : ""}
                          </p>
                        ))}
                        <p className="text-muted-foreground">{h.result}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
