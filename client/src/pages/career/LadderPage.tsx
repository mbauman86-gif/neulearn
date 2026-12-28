import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { careerRequest, newClientKey, type Award, type Competency } from "./careerApi";
import { CareerPage, LoadProblem, Message, ProofStates } from "./CareerShell";

interface Level { id: string; name: string; summary: string | null }
interface LadderCompetency extends Competency {
  standard: string;
  checks: Array<{ id: string; title: string; situation: string | null }>;
}
interface Ladder {
  role: { name: string } | null;
  level: Level | null;
  nextLevel: Level | null;
  certifications: Array<{
    id: string;
    name: string;
    requiredForNextLevel: boolean;
    award: Award | null;
    readyForReview: boolean;
    competencies: LadderCompetency[];
  }>;
}
interface Evidence {
  id: string;
  kind: "KNOWLEDGE" | "FIELD";
  competency: string;
  result: "PASS" | "NOT_YET";
  observedOn: string;
  situation: string | null;
  jobRef: string | null;
  note: string | null;
  itemsIssued: number | null;
  itemsCorrect: number | null;
  signedBy: string | null;
  voided: boolean;
  voidReason: string | null;
}
interface Check {
  id: string;
  title: string;
  questions: Array<{ id: string; prompt: string; options: Array<{ id: string; text: string }> }>;
}
interface CheckResult { result: string; itemsIssued: number; itemsCorrect: number; scorePercent: number }

function CheckForm({ checkId, onClose }: { checkId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  // One key for this sitting: a double tap or a retry saves one result.
  const [clientKey] = useState(newClientKey);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<CheckResult | null>(null);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const check = useQuery({
    queryKey: ["career", "check", checkId],
    queryFn: () => careerRequest<{ check: Check }>(`/checks/${checkId}`).then((r) => r.check),
  });

  if (check.isLoading) return <Message title="Loading..." />;
  if (check.error || !check.data) return <LoadProblem error={check.error} />;

  if (result) {
    return (
      <Card>
        <CardHeader><CardTitle>{result.result === "PASS" ? "You passed this check" : "Not yet"}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p>You got {result.itemsCorrect} of {result.itemsIssued} right ({result.scorePercent}%).</p>
          <Button className="min-h-11" onClick={onClose} data-testid="button-check-done">Back to my ladder</Button>
        </CardContent>
      </Card>
    );
  }

  const unanswered = check.data.questions.filter((q) => !answers[q.id]).length;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setError("");
    try {
      const saved = await careerRequest<{ result: CheckResult }>(`/checks/${checkId}/submit`, { clientKey, answers });
      setResult(saved.result);
      await queryClient.invalidateQueries({ queryKey: ["career"] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <h1 className="text-xl font-semibold">{check.data.title}</h1>
      {check.data.questions.map((q) => (
        <fieldset key={q.id} className="space-y-2">
          <legend className="mb-2 font-medium">{q.prompt}</legend>
          {q.options.map((o) => (
            <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2">
              <input
                type="radio" className="h-5 w-5" name={q.id} checked={answers[q.id] === o.id}
                onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))}
              />
              {o.text}
            </label>
          ))}
        </fieldset>
      ))}
      {unanswered > 0 && <p className="text-sm text-muted-foreground">{unanswered} left to answer. Skipped questions count as wrong.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-3">
        <Button type="submit" className="min-h-11" disabled={isSending} data-testid="button-check-submit">
          {isSending ? "Sending..." : "Send my answers"}
        </Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

function LadderBody() {
  const [openCheck, setOpenCheck] = useState<string | null>(null);
  const ladder = useQuery({
    queryKey: ["career", "ladder"], queryFn: () => careerRequest<Ladder>("/me/ladder"), staleTime: 0,
  });
  const history = useQuery({
    queryKey: ["career", "evidence"],
    queryFn: () => careerRequest<{ evidence: Evidence[] }>("/me/evidence").then((r) => r.evidence),
    staleTime: 0,
  });

  if (openCheck) return <CheckForm checkId={openCheck} onClose={() => setOpenCheck(null)} />;
  if (ladder.isLoading) return <Message title="Loading..." />;
  if (ladder.error || !ladder.data) return <LoadProblem error={ladder.error} />;
  const { role, level, nextLevel, certifications } = ladder.data;
  if (!level) return <Message title="You have not been given a level yet">Ask your manager to set one.</Message>;

  return (
    <>
      <section>
        <p className="text-sm text-muted-foreground">{role?.name}</p>
        <h1 className="text-2xl font-semibold" data-testid="text-career-level">{level.name}</h1>
        <p>{nextLevel ? `Next: ${nextLevel.name}` : "This is the top level."}</p>
      </section>

      {certifications.map((cert) => (
        <Card key={cert.id}>
          <CardHeader>
            <CardTitle className="text-lg">{cert.name}</CardTitle>
            <div className="flex flex-wrap gap-2">
              {cert.requiredForNextLevel && <Badge variant="secondary">Needed for your next level</Badge>}
              {cert.award && <Badge>{cert.award.status === "ACTIVE" ? `Certified ${cert.award.awardedOn}` : `Certification ${cert.award.status.toLowerCase()}`}</Badge>}
              {cert.readyForReview && <Badge>Ready for review</Badge>}
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {cert.competencies.map((c) => (
              <div key={c.id} className="space-y-3 border-t pt-4" data-testid={`competency-${c.id}`}>
                <h2 className="font-semibold">{c.name}</h2>
                <p className="text-sm text-muted-foreground">{c.standard}</p>
                <ProofStates competency={c} />
                <p className="text-sm">
                  You passed on {c.knowledge.daysPassed} {c.knowledge.daysPassed === 1 ? "day" : "days"} across{" "}
                  {c.knowledge.situationsPassed} {c.knowledge.situationsPassed === 1 ? "situation" : "situations"}.
                  Field sign-offs so far: {c.field.signoffs}.
                </p>
                {c.left.length > 0 && (
                  <div className="text-sm">
                    <p className="font-medium">What is left</p>
                    <ul className="list-disc pl-5">{c.left.map((step) => <li key={step}>{step}</li>)}</ul>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {c.checks.map((check) => (
                    <Button key={check.id} variant="outline" className="min-h-11" onClick={() => setOpenCheck(check.id)}>
                      Take check: {check.situation ?? check.title}
                    </Button>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
      {certifications.length === 0 && <Message title="No approved certifications yet" />}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">My record</h2>
        {history.error && <p className="text-sm text-destructive">{(history.error as Error).message}</p>}
        {history.data?.length === 0 && <p className="text-muted-foreground">Nothing recorded yet.</p>}
        {history.data?.map((e) => (
          <div key={e.id} className="rounded-md border p-3 text-sm">
            <p className="font-medium">
              {e.competency}: {e.kind === "FIELD" ? (e.result === "PASS" ? "Meets standard" : "Not yet") : (e.result === "PASS" ? "Check passed" : "Check not passed yet")}
              {e.voided && " (void, does not count)"}
            </p>
            <p className="text-muted-foreground">
              {e.observedOn}
              {e.kind === "KNOWLEDGE" && `, ${e.itemsCorrect} of ${e.itemsIssued} right`}
              {e.jobRef && `, job ${e.jobRef}`}
              {e.signedBy && `, signed by ${e.signedBy}`}
            </p>
            {e.note && <p className="mt-1">{e.note}</p>}
            {e.voidReason && <p className="mt-1">Why it was voided: {e.voidReason}</p>}
          </div>
        ))}
      </section>
    </>
  );
}

export default function LadderPage() {
  return <CareerPage path="/career/ladder"><LadderBody /></CareerPage>;
}
