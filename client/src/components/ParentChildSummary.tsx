import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { skillHref } from "@/components/SkillEvidenceCard";
import type { SkillList } from "@shared/skillEvidence";
import { kidGoalName } from "@shared/kidGoalNames";

type Play = {
  chosen: { line: string };
  racingAhead: Array<{ subject: string; line: string }>;
  stuck: { skillName?: string; line: string } | null;
};
type Goals = {
  needsReviewSkills?: Array<{ id: string; name: string; subject: string }>;
  yearGoalProgress?: Array<{ goalTitle: string; subject: string; progressPercent: number }>;
};

function goTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

const linkClass = "inline-flex min-h-[40px] items-center text-sm font-medium text-primary underline underline-offset-2";

const GOALS_SHOWN = 3;

export default function ParentChildSummary({ childId, childName }: { childId: string; childName: string }) {
  const [showAllGoals, setShowAllGoals] = useState(false);
  const play = useQuery<Play>({ queryKey: ["/api/parent/children", childId, "play-summary"] });
  const skills = useQuery<SkillList>({ queryKey: ["/api/parent/children", childId, "skill-evidence"] });
  const sessions = useQuery<{ sessionsThisWeek: number }>({ queryKey: ["/api/parent/children/" + childId + "/sessions"] });
  const goals = useQuery<Goals>({ queryKey: ["/api/curriculum/progression", childId] });

  const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recent = (skills.data?.skills ?? []).filter((s) => s.lastPracticedAt && new Date(s.lastPracticedAt).getTime() >= since);
  const goalList = goals.data?.yearGoalProgress ?? [];
  const review = goals.data?.needsReviewSkills ?? [];
  const stuck = play.data?.stuck ?? null;
  const loadingHelp = play.isLoading || goals.isLoading;
  const helpFailed = play.isError || goals.isError || !play.data || !goals.data;

  return (
    <Card data-testid={"parent-summary-" + childId}>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">{childName} at a glance</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <dl className="space-y-3 text-sm leading-snug">
          <div data-testid={"summary-activity-" + childId}>
            <dt className="text-xs text-muted-foreground">What {childName} did in the last 7 days</dt>
            <dd>
              {skills.isLoading ? "Loading..." : skills.isError || !skills.data ? "Recent activity could not be loaded." : (
                recent.length > 0
                  ? <>Practiced {recent.slice(0, 4).map((s, i) => (
                      <span key={s.id}>{i > 0 && ", "}<Link href={skillHref(childId, s.id)} className="underline underline-offset-2">{s.name.replace(/_/g, " ")}</Link></span>
                    ))}{recent.length > 4 && " and " + (recent.length - 4) + " more"}.</>
                  : play.data && play.data.chosen.line.startsWith("Still getting to know")
                    ? "No practice recorded yet."
                    : null
              )}
            </dd>
            {play.data && !play.data.chosen.line.startsWith("Still getting to know") && <dd>{play.data.chosen.line}</dd>}
            {play.data?.racingAhead.map((a) => <dd key={a.subject}>{a.line}</dd>)}
          </div>
          <div data-testid={"summary-goals-" + childId}>
            <dt className="text-xs text-muted-foreground">Year-end goals</dt>
            {goals.isLoading ? <dd>Loading...</dd> : goals.isError || !goals.data ? <dd>Goals could not be loaded.</dd> :
              goalList.length > 0 ? (
                <>
                  <dd>
                    <ul className="space-y-0.5">
                      {(showAllGoals ? goalList : goalList.slice(0, GOALS_SHOWN)).map((g, i) => (
                        <li key={g.goalTitle + i}>
                          <span className="min-w-0 break-words" title={g.goalTitle}>{kidGoalName(g.goalTitle)}: <span className="whitespace-nowrap tabular-nums">{Math.round(g.progressPercent)}%</span></span>
                        </li>
                      ))}
                    </ul>
                  </dd>
                  {goalList.length > GOALS_SHOWN && (
                    <dd>
                      <button
                        type="button"
                        data-testid={"summary-goals-toggle-" + childId}
                        className="min-h-[32px] text-sm font-medium text-primary underline underline-offset-2"
                        onClick={() => setShowAllGoals((v) => !v)}
                      >
                        {showAllGoals ? "Show fewer" : "Show all " + goalList.length + " goals"}
                      </button>
                    </dd>
                  )}
                  <dd className="text-xs text-muted-foreground">Each percent is the share of that goal's skills {childName} can already do well.</dd>
                </>
              ) : <dd>Year-end goals will appear once there are goals to track.</dd>}
          </div>
          <div data-testid={"summary-sessions-" + childId}>
            <dt className="text-xs text-muted-foreground">Sessions</dt>
            <dd>
              {sessions.isLoading ? "Loading sessions..." : sessions.isError || !sessions.data ? "Sessions could not be loaded." :
                sessions.data.sessionsThisWeek + (sessions.data.sessionsThisWeek === 1 ? " session" : " sessions") + " this week. Time you spend viewing as " + childName + " is not counted."}
            </dd>
          </div>
          <div data-testid={"summary-help-" + childId}>
            <dt className="text-xs text-muted-foreground">Where {childName} may need help</dt>
            {stuck && <dd className="mt-1 rounded-md border border-amber-300 bg-amber-50 p-2 dark:border-amber-800 dark:bg-amber-950/30">{stuck.line}</dd>}
            {review.length > 0 && (
              <dd>
                Practice again together: {review.slice(0, 3).map((s) => s.name.replace(/_/g, " ")).join(", ")}
                {review.length > 3 ? " and " + (review.length - 3) + " more" : ""}.
              </dd>
            )}
            {!stuck && review.length === 0 && (
              <dd>
                {loadingHelp ? "Loading..." : helpFailed
                  ? "Some details could not be loaded. Open Skill Mastery below to check."
                  : recent.length === 0 && (skills.data?.skills ?? []).every((s) => s.verdict === "not_started")
                    ? "Nothing to flag yet. This will update as " + childName + " plays."
                    : "Nothing to flag. No skill needs extra help right now."}
              </dd>
            )}
          </div>
        </dl>
        {(helpFailed && (stuck || review.length > 0)) && !loadingHelp && (
          <p className="text-xs text-muted-foreground">Some other details could not be loaded.</p>
        )}
        <div className="flex flex-wrap gap-x-4 border-t pt-1">
          <button type="button" className={linkClass} onClick={() => goTo("adaptation-section")}>Adjust how NeuLearn adapts</button>
          <button type="button" className={linkClass} onClick={() => goTo("sessions-section")}>Session details</button>
          <button type="button" className={linkClass} onClick={() => goTo("my-children")}>Child settings</button>
        </div>
      </CardContent>
    </Card>
  );
}
