import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { careerRequest, newClientKey, type Award, type ProvenCompetency } from "./careerApi";
import { CareerPage, LoadProblem, Message, ProofStates } from "./CareerShell";

interface Person {
  membershipId: string;
  name: string;
  isEmployee: boolean;
  isSelf: boolean;
  level: string | null;
  certifications: Array<{
    id: string; name: string; award: Award | null; readyForReview: boolean; competencies: ProvenCompetency[];
  }>;
}
interface Team {
  today: string;
  people: Person[];
  canSign: Array<{ competencyId: string; name: string; certification: string; standard: string; checklist: string[] }>;
}

const FIELD_CLASS = "min-h-11 w-full rounded-md border border-input bg-background px-3 text-base";

function SignoffForm({ team }: { team: Team }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const blank = {
    membershipId: "", competencyId: "", observedOn: team.today, jobRef: "", note: "", clientKey: newClientKey(),
  };
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const people = team.people.filter((p) => p.isEmployee && !p.isSelf);
  const skill = team.canSign.find((c) => c.competencyId === form.competencyId);

  // Any edit makes it a different form, so it gets a new key. A plain retry keeps the old one.
  const update = (change: Partial<typeof blank>) => setForm((f) => ({ ...f, ...change, clientKey: newClientKey() }));

  const send = async (decision: "MEETS_STANDARD" | "NOT_YET") => {
    if (!form.membershipId || !form.competencyId || !form.jobRef.trim()) {
      setError("Pick a person and a skill, and add the job number.");
      return;
    }
    if (decision === "NOT_YET" && !form.note.trim()) {
      setError("Add a note that says what to work on next.");
      return;
    }
    setIsSending(true);
    setError("");
    try {
      // The decision is part of the key: changing your mind after a failed send is a new form.
      const saved = await careerRequest<{ duplicate: boolean; alreadyRecorded?: boolean; message?: string }>(
        "/manager/signoffs", { ...form, decision, clientKey: `${form.clientKey}-${decision}` });
      toast(saved.alreadyRecorded
        ? { title: "Already recorded", description: saved.message }
        : { title: "Sign-off saved" });
      setForm({ ...blank, clientKey: newClientKey() });
      await queryClient.invalidateQueries({ queryKey: ["career"] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsSending(false);
    }
  };

  if (team.canSign.length === 0) {
    return <p className="text-muted-foreground">You are not approved to sign off on a certification yet.</p>;
  }
  return (
    <Card>
      <CardHeader><CardTitle className="text-lg">Record a field sign-off</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="signoff-person">Person</Label>
          <select id="signoff-person" className={FIELD_CLASS} value={form.membershipId}
            onChange={(e) => update({ membershipId: e.target.value })} data-testid="select-signoff-person">
            <option value="">Choose a person</option>
            {people.map((p) => <option key={p.membershipId} value={p.membershipId}>{p.name}</option>)}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="signoff-skill">Skill</Label>
          <select id="signoff-skill" className={FIELD_CLASS} value={form.competencyId}
            onChange={(e) => update({ competencyId: e.target.value })} data-testid="select-signoff-skill">
            <option value="">Choose a skill</option>
            {team.canSign.map((c) => <option key={c.competencyId} value={c.competencyId}>{c.name}</option>)}
          </select>
        </div>
        {skill && (
          <div className="rounded-md bg-muted p-3 text-sm">
            <p>{skill.standard}</p>
            {skill.checklist.length > 0 && (
              <ul className="mt-2 list-disc pl-5">{skill.checklist.map((item) => <li key={item}>{item}</li>)}</ul>
            )}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="signoff-date">Date you watched the work</Label>
            <Input id="signoff-date" type="date" max={team.today} className="min-h-11 text-base" value={form.observedOn}
              onChange={(e) => update({ observedOn: e.target.value })} data-testid="input-signoff-date" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="signoff-job">Job number</Label>
            <Input id="signoff-job" className="min-h-11 text-base" value={form.jobRef} autoComplete="off"
              onChange={(e) => update({ jobRef: e.target.value })} data-testid="input-signoff-job" />
            <p className="text-xs text-muted-foreground">Number only. No customer names or addresses.</p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="signoff-note">Note</Label>
          <Textarea id="signoff-note" className="text-base" maxLength={1000} value={form.note}
            onChange={(e) => update({ note: e.target.value })} data-testid="input-signoff-note" />
          <p className="text-xs text-muted-foreground">Needed for Not yet. They will read this, so say what to do next. Leave out customer details.</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Button className="min-h-12" disabled={isSending} onClick={() => send("MEETS_STANDARD")} data-testid="button-meets-standard">
            Meets standard
          </Button>
          <Button variant="outline" className="min-h-12" disabled={isSending} onClick={() => send("NOT_YET")} data-testid="button-not-yet">
            Not yet
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ManagerBody() {
  const team = useQuery({
    queryKey: ["career", "team"], queryFn: () => careerRequest<Team>("/manager/team"), staleTime: 0,
  });
  if (team.isLoading) return <Message title="Loading..." />;
  if (team.error || !team.data) return <LoadProblem error={team.error} />;
  const people = team.data.people.filter((p) => p.isEmployee);

  return (
    <>
      <h1 className="text-2xl font-semibold">My team</h1>
      <SignoffForm team={team.data} />
      {people.length === 0 && <p className="text-muted-foreground">No one is on your team yet.</p>}
      {people.map((p) => (
        <Card key={p.membershipId}>
          <CardHeader>
            <CardTitle className="text-lg">{p.name}</CardTitle>
            <p className="text-sm text-muted-foreground">{p.level ?? "No level yet"}</p>
          </CardHeader>
          <CardContent className="space-y-6">
            {p.certifications.map((cert) => (
              <div key={cert.id} className="space-y-4">
                <p className="font-medium">
                  {cert.name}
                  {cert.award?.status === "ACTIVE" && ": certified"}
                  {cert.readyForReview && ": ready for review"}
                </p>
                {cert.competencies.map((c) => (
                  <div key={c.id} className="space-y-2 border-t pt-3 text-sm">
                    <p>{c.name}</p>
                    <ProofStates competency={c} />
                    {c.left.length > 0 && <ul className="list-disc pl-5">{c.left.map((step) => <li key={step}>{step}</li>)}</ul>}
                  </div>
                ))}
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </>
  );
}

export default function ManagerPage() {
  return <CareerPage path="/career/manager"><ManagerBody /></CareerPage>;
}
