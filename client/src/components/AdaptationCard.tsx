import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Sparkles, Undo2, Pin } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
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
  };
}

// "How NeuLearn is adapting" card for one child on the parent dashboard
// (v1-plan.md acceptance checks 1, 5). Plain words only — no mind-type labels.
export default function AdaptationCard({ childId, childName }: { childId: string; childName: string }) {
  const queryKey = ["/api/parent/children", childId, "adaptation"];

  const { data, isLoading } = useQuery<AdaptationView>({ queryKey });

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

  // The latest change that has not already been undone — the one Undo acts on.
  const latestActiveChange = data?.changes?.find((c) => !c.undone);

  return (
    <Card data-testid={`adaptation-card-${childId}`}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          How NeuLearn is adapting for {childName}
        </CardTitle>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <Pin className="w-3 h-3" /> Pin
          </span>
          <Switch
            checked={!!data?.state?.pinned}
            onCheckedChange={() => pinMutation.mutate()}
            disabled={pinMutation.isPending}
            data-testid={`adaptation-pin-${childId}`}
            aria-label="Pin the current setup so NeuLearn makes no automatic changes"
          />
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : (
          <>
            {data?.state?.pinned && (
              <p className="text-xs text-muted-foreground mb-2">
                Pinned — NeuLearn will keep this setup and make no automatic changes.
              </p>
            )}
            <ul className="space-y-2">
              {(data?.summaryLines ?? []).map((line, i) => (
                <li key={i} className="text-sm leading-snug" data-testid={`adaptation-line-${childId}-${i}`}>
                  {line}
                </li>
              ))}
            </ul>
            {latestActiveChange && (
              <div className="mt-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => undoMutation.mutate(latestActiveChange.id)}
                  disabled={undoMutation.isPending}
                  data-testid={`adaptation-undo-${childId}`}
                >
                  <Undo2 className="w-3 h-3 mr-1" />
                  Undo latest change
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
