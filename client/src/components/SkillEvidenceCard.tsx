import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ChevronRight, ClipboardCheck } from "lucide-react";
import { VERDICT_LABEL, type SkillList, type SkillSummary, type SkillVerdict } from "@shared/skillEvidence";

const VERDICT_STYLE: Record<SkillVerdict, string> = {
  not_started: "bg-muted text-muted-foreground border-border",
  learning: "bg-sky-100 text-sky-900 border-sky-200",
  practicing: "bg-amber-100 text-amber-900 border-amber-200",
  mastered: "bg-emerald-100 text-emerald-900 border-emerald-200",
  no_verdict: "bg-muted text-foreground border-border",
};

export function VerdictBadge({ verdict, large = false }: { verdict: SkillVerdict; large?: boolean }) {
  return (
    <span className={`shrink-0 rounded-full border font-semibold ${large ? "px-3.5 py-1 text-base" : "px-2.5 py-0.5 text-xs"} ${VERDICT_STYLE[verdict]}`} data-testid="skill-verdict">
      {VERDICT_LABEL[verdict]}
    </span>
  );
}

export const subjectLabel = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
export const dayLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const skillHref = (childId: string, skillId: string) => `/parent/child/${childId}/skills/${skillId}`;

function SkillRow({ childId, skill }: { childId: string; skill: SkillSummary }) {
  const meta = [subjectLabel(skill.subject)];
  if (skill.lessons > 0) meta.push(`${skill.lessons} ${skill.lessons === 1 ? "lesson" : "lessons"}`);
  if (skill.lastPracticedAt && skill.verdict !== "not_started") meta.push(`last on ${dayLabel(skill.lastPracticedAt)}`);
  return (
    <li>
      <Link
        href={skillHref(childId, skill.id)}
        className="flex items-center gap-3 rounded-lg border px-3 py-2.5 hover:bg-muted/60"
        data-testid={`skill-row-${skill.id}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{skill.name}</span>
          <span className="block text-xs text-muted-foreground">{meta.join(", ")}</span>
        </span>
        <VerdictBadge verdict={skill.verdict} />
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

export default function SkillEvidenceCard({ childId, childName }: { childId: string; childName: string }) {
  const [showAll, setShowAll] = useState(false);
  const { data, isLoading, error, refetch } = useQuery<SkillList>({
    queryKey: ["/api/parent/children", childId, "skill-evidence"],
    refetchOnMount: "always",
  });
  const started = data?.skills.filter((s) => s.verdict !== "not_started") ?? [];
  const waiting = data?.skills.filter((s) => s.verdict === "not_started") ?? [];

  return (
    <Card data-testid={`skill-evidence-card-${childId}`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-primary" />
          {childName}'s skills
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">Loading skills...</p>}
        {error && (
          <div className="text-sm space-y-2">
            <p>We could not load {childName}'s skills.</p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>Try again</Button>
          </div>
        )}
        {data && (
          <>
            {started.length === 0 ? (
              <p className="text-sm text-muted-foreground" data-testid="skill-evidence-empty">
                {childName} has not worked on any skills yet. After the first lesson, each skill will show up here with what {childName} did.
              </p>
            ) : (
              <ul className="space-y-2">
                {started.map((s) => <SkillRow key={s.id} childId={childId} skill={s} />)}
              </ul>
            )}
            {waiting.length > 0 && (
              <div className="space-y-2">
                <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)} data-testid={`skill-show-all-${childId}`} aria-expanded={showAll}>
                  {showAll ? "Hide skills not started" : `Show ${waiting.length} skills not started yet`}
                </Button>
                {showAll && (
                  <ul className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {waiting.map((s) => <SkillRow key={s.id} childId={childId} skill={s} />)}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
