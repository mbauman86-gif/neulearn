import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { careerRequest, type Award, type ProvenCompetency } from "./careerApi";
import { CareerPage, LoadProblem, Message } from "./CareerShell";

interface Row { membershipId: string; name: string; level: string | null; certificationId: string; certification: string }
interface Overview {
  certified: Array<Row & { award: Award & { awardedBy: string | null }; competencies: ProvenCompetency[] }>;
  close: Array<Row & {
    readyForReview: boolean; skillsComplete: number; skillsTotal: number; left: Array<{ skill: string; left: string[] }>;
  }>;
  pendingSignoffs: Array<Row & { skill: string; signoffs: number }>;
}
interface ReadyItem extends Row { isSelf: boolean; competencies: ProvenCompetency[] }

function ProofList({ competencies }: { competencies: ProvenCompetency[] }) {
  return (
    <ul className="space-y-2 text-sm">
      {competencies.map((c) => (
        <li key={c.id}>
          <p className="font-medium">{c.name}</p>
          <p className="text-muted-foreground">
            Checks passed on {c.knowledge.daysPassed} days across {c.knowledge.situationsPassed} situations.
          </p>
          {c.proof.map((p) => (
            <p key={p.evidenceId}>
              {p.observedOn}, job {p.jobRef}: {p.decision === "MEETS_STANDARD" ? "Meets standard" : "Not yet"}, signed by {p.signedBy}
              {p.note && `. Note: ${p.note}`}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}

function OwnerBody() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [awarding, setAwarding] = useState(false);
  const overview = useQuery({
    queryKey: ["career", "overview"], queryFn: () => careerRequest<Overview>("/owner/overview"), staleTime: 0,
  });
  const queue = useQuery({
    queryKey: ["career", "review-queue"],
    queryFn: () => careerRequest<{ ready: ReadyItem[] }>("/manager/review-queue").then((r) => r.ready),
    staleTime: 0,
  });

  if (overview.isLoading || queue.isLoading) return <Message title="Loading..." />;
  const problem = overview.error || queue.error;
  if (problem || !overview.data || !queue.data) return <LoadProblem error={problem} />;
  const { certified, close, pendingSignoffs } = overview.data;

  const award = async (item: ReadyItem) => {
    if (!window.confirm(`Award "${item.certification}" to ${item.name}?`)) return;
    setAwarding(true);
    try {
      await careerRequest("/awards", { membershipId: item.membershipId, certificationId: item.certificationId });
      toast({ title: `${item.name} is certified` });
    } catch (err) {
      toast({ title: "Not awarded", description: (err as Error).message, variant: "destructive" });
    } finally {
      setAwarding(false);
      await queryClient.invalidateQueries({ queryKey: ["career"] });
    }
  };

  return (
    <>
      <h1 className="text-2xl font-semibold">Overview</h1>

      <Card>
        <CardHeader><CardTitle className="text-lg">Ready for review ({queue.data.length})</CardTitle></CardHeader>
        <CardContent className="space-y-6">
          {queue.data.length === 0 && <p className="text-muted-foreground">No one is waiting for a review.</p>}
          {queue.data.map((item) => (
            <div key={`${item.membershipId}-${item.certificationId}`} className="space-y-3">
              <p className="font-semibold">{item.name}: {item.certification}</p>
              <ProofList competencies={item.competencies} />
              <Button className="min-h-11" disabled={awarding || item.isSelf} onClick={() => award(item)} data-testid="button-award">
                {item.isSelf ? "Someone else must review this" : "Award certification"}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg">Certified ({certified.length})</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {certified.length === 0 && <p className="text-muted-foreground">No one is certified yet.</p>}
          {certified.map((r) => (
            <details key={`${r.membershipId}-${r.certificationId}`}>
              <summary className="min-h-11 cursor-pointer py-2">
                <span className="font-semibold">{r.name}</span>: {r.certification}. Awarded {r.award.awardedOn} by {r.award.awardedBy}
                {r.award.expiresOn && `, expires ${r.award.expiresOn}`}
              </summary>
              <ProofList competencies={r.competencies} />
            </details>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg">Close ({close.length})</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {close.length === 0 && <p className="text-muted-foreground">No one has finished a full skill yet.</p>}
          {close.map((r) => (
            <div key={`${r.membershipId}-${r.certificationId}`} className="text-sm">
              <p><span className="font-semibold">{r.name}</span>: {r.skillsComplete} of {r.skillsTotal} skills complete</p>
              <ul className="list-disc pl-5">
                {r.left.map((l) => <li key={l.skill}>{l.skill}: {l.left.join(". ")}</li>)}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg">Waiting for a field sign-off ({pendingSignoffs.length})</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {pendingSignoffs.length === 0 && <p className="text-muted-foreground">No sign-offs are holding anyone up.</p>}
          {pendingSignoffs.map((r) => (
            <p key={`${r.membershipId}-${r.skill}`}>
              <span className="font-semibold">{r.name}</span>: {r.skill}. Sign-offs so far: {r.signoffs}
            </p>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

export default function OwnerPage() {
  return <CareerPage path="/career/owner"><OwnerBody /></CareerPage>;
}
