import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, CheckCircle2, Circle } from "lucide-react";
import { VerdictBadge, dayLabel, subjectLabel } from "@/components/SkillEvidenceCard";
import { VERDICT_LABEL, type AnswerRound, type LessonEvidence, type SkillEvidence, type SkillVerdict } from "@shared/skillEvidence";

const STEPS: SkillVerdict[] = ["learning", "practicing", "mastered"];
const count = (n: number, one: string) => `${n} ${n === 1 ? one : one + "s"}`;

function roundText(r: AnswerRound, name: string): string {
  if (r.byParent) {
    return "Answered while a parent was viewing: \"" + r.firstAnswer + "\"" + (r.firstRight ? ", right" : r.skipped ? ", skipped" : ", not right") + ". Not counted toward mastery.";
  }
  if (r.tries === 0) return "Skipped.";
  const said = `${name} answered "${r.firstAnswer}".`;
  if (r.firstRight) return `${said} Right on the first try.`;
  if (r.gotIt) return `${said} Got it on try ${r.tries}.`;
  return `${said} Not right after ${count(r.tries, "try").replace("trys", "tries")}${r.skipped ? ", then skipped" : ""}.`;
}

function byDay(data: SkillEvidence) {
  return (data.breakdown?.days ?? []).map((d) => ({
    ...d,
    at: d.day + "T12:00:00",
    right: d.firstTryRight,
    total: d.firstTryTotal,
  }));
}

function Lesson({ lesson, name, open }: { lesson: LessonEvidence; name: string; open: boolean }) {
  const when = new Date(lesson.at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const facts = [lesson.isCheck ? "Mastery check" : "Lesson", `${lesson.difficulty} level`, lesson.finished ? "finished" : "not finished"];
  return (
    <details open={open} className="rounded-lg border" data-testid="evidence-lesson">
      <summary className="cursor-pointer px-3 py-2.5">
        <span className="text-sm font-medium">{when}</span>
        <span className="block text-xs text-muted-foreground">
          {facts.join(", ")}
          {lesson.firstTryTotal > 0 && `. ${lesson.firstTryRight} of ${lesson.firstTryTotal} first answers by ${name} right`}
        </span>
      </summary>
      <ol className="space-y-3 border-t px-3 py-3">
        {lesson.questions.length === 0 && <li className="text-sm text-muted-foreground">No answers were recorded for this lesson.</li>}
        {lesson.questions.map((q) => (
          <li key={q.questionId} className="text-sm" data-testid="evidence-question">
            <p className="font-medium">
              {q.handsOn && <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-xs font-semibold" data-testid="evidence-hands-on">Hands-on</span>}
              {q.prompt ?? "Question text was not saved."}
            </p>
            {q.rounds.map((r, i) => (
              <p key={i} className="text-muted-foreground">
                {i > 0 && <span className="font-medium text-foreground">Asked again: </span>}
                {roundText(r, name)}
              </p>
            ))}
            <p className="text-xs text-muted-foreground">Right answer: {q.correctAnswer}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}

function Breakdown({ data }: { data: SkillEvidence }) {
  const b = data.breakdown;
  if (!b || data.id.startsWith("activity-")) return null;
  const t = data.totals;
  const total = t.firstTryTotal + b.finishedLessons;
  const right = t.firstTryRight + b.finishedRight;
  const matches = total === b.levelTotal && right === b.levelRight;
  const rows = [
    {
      label: "First answers by " + data.childName,
      value: t.firstTryTotal > 0 ? t.firstTryRight + " of " + t.firstTryTotal + " right" : "None yet",
      help: "Each question counts once per lesson. The lesson history lists " + count(t.questions, "question") + ", including any that only a parent answered or that were skipped.",
    },
    {
      label: "Finished lessons",
      value: b.finishedLessons > 0 ? b.finishedRight + " of " + b.finishedLessons + " right" : "None yet",
      help: "Each finished lesson adds one result. It counts as right when at least 70% of its questions were right on the first try.",
    },
    {
      label: "Combined results used for the checklist",
      value: b.levelTotal > 0 ? b.levelRight + " of " + b.levelTotal + " right" : "None yet",
      help: matches
        ? t.firstTryTotal + " first " + (t.firstTryTotal === 1 ? "answer" : "answers") + " + " + count(b.finishedLessons, "finished lesson") + " = " + count(total, "result") + ". Right: " + t.firstTryRight + " + " + b.finishedRight + " = " + right + "."
        : "The lessons below show " + right + " of " + total + " right. The saved level count is " + b.levelRight + " of " + b.levelTotal + ". The difference can come from mastery checks, older records or earlier parent previews. The checklist uses the saved count.",
    },
    {
      label: "Practice days shown below",
      value: count(b.days.length, "day"),
      help: b.days.length === b.levelDays
        ? "The checklist counts the same number of days. Parent answers on their own do not add a day."
        : "The checklist counts " + count(b.levelDays, "saved practice day") + ". The difference can come from older records or earlier parent previews.",
    },
  ];
  return (
    <Card data-testid="evidence-breakdown">
      <CardHeader className="pb-2"><CardTitle className="text-base">How these numbers add up</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <dl className="divide-y">
          {rows.map((row) => (
            <div key={row.label} className="py-2 text-sm">
              <dt className="font-medium">{row.label}</dt>
              <dd className="font-semibold">{row.value}</dd>
              <dd className="text-xs text-muted-foreground">{row.help}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground" data-testid="evidence-excluded">
          Not counted: {b.laterAnswers} {b.laterAnswers === 1 ? "retry or repeated answer" : "retries or repeated answers"}, and {count(b.parentAnswers, "parent answer")}.
        </p>
      </CardContent>
    </Card>
  );
}

export default function SkillEvidencePage() {
  const { childId, skillId } = useParams<{ childId: string; skillId: string }>();
  const [all, setAll] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const { data, isLoading, error } = useQuery<SkillEvidence>({
    queryKey: ["/api/parent/children", childId, "skill-evidence", skillId],
    refetchOnMount: "always",
  });

  const loaded = !!data;
  useEffect(() => { top.current?.scrollIntoView(); }, [skillId, loaded]);

  const back = (
    <Link href="/parent/dashboard" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="h-4 w-4" /> Back to dashboard
    </Link>
  );
  if (isLoading) return <div className="max-w-3xl mx-auto px-4 py-8 space-y-4">{back}<p>Loading...</p></div>;
  if (error || !data) return <div className="max-w-3xl mx-auto px-4 py-8 space-y-4">{back}<p>We could not load this skill.</p></div>;

  const name = data.childName;
  const days = byDay(data);
  const newest = [...data.history].reverse();
  const shown = all ? newest : newest.slice(0, 5);
  const stepAt = STEPS.indexOf(data.verdict);
  const askedAgain = data.history.some((l) => l.questions.some((q) => q.rounds.length > 1));

  return (
    <div ref={top} className="max-w-3xl mx-auto px-4 md:px-8 py-8 space-y-5" data-testid="skill-evidence-page">
      {back}
      <header className="space-y-1">
        <p className="text-sm text-muted-foreground">{name}, {subjectLabel(data.subject)}</p>
        <h1 className="text-2xl font-semibold">{data.name}</h1>
        {data.description && <p className="text-sm text-muted-foreground">{data.description}</p>}
        {data.kidName && <p className="text-sm text-muted-foreground">{name} sees this as "{data.kidName}".</p>}
      </header>

      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">Where {name} is:</span>
            <VerdictBadge verdict={data.verdict} large />
          </div>
          <p className="text-base leading-relaxed" data-testid="evidence-sentence">{data.sentence}</p>
          {stepAt >= 0 && (
            <ol className="grid grid-cols-3 gap-2 text-center text-xs" aria-label="Levels">
              {STEPS.map((s, i) => (
                <li key={s} className={`rounded-md border px-2 py-1.5 ${i === stepAt ? "border-primary bg-primary/10 font-semibold" : "text-muted-foreground"}`} aria-current={i === stepAt ? "step" : undefined}>
                  {VERDICT_LABEL[s]}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Breakdown data={data} />

      {!data.id.startsWith("activity-") && <Card data-testid="evidence-rule">
        <CardHeader className="pb-2"><CardTitle className="text-base">{data.rule.heading}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <ul className="divide-y">
            {data.rule.checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2 py-2 text-sm">
                {c.met
                  ? <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" aria-label="Met" />
                  : <Circle className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" aria-label="Not yet" />}
                <span className="flex-1">
                  <span className="block font-medium">{c.label}</span>
                  <span className="block text-xs text-muted-foreground">Needs {c.need}</span>
                  {c.help && <span className="block text-xs text-muted-foreground">{c.help}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-medium">{c.have}</span>
                  <span className={`block text-xs ${c.met ? "text-emerald-700" : "text-muted-foreground"}`}>{c.met ? "Met" : "Not yet"}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="space-y-1 text-xs text-muted-foreground">
            {data.rule.notes.map((n) => <p key={n}>{n}</p>)}
          </div>
        </CardContent>
      </Card>}

      {data.history.length === 0 ? (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground" data-testid="evidence-no-history">
            No lessons with answers have been recorded for this skill yet.
          </CardContent>
        </Card>
      ) : (
        <>
          <Card data-testid="evidence-over-time">
            <CardHeader className="pb-2"><CardTitle className="text-base">Practice day by day</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm" data-testid="evidence-totals">
                Across {count(days.length, "practice day")}: {data.totals.firstTryRight} of {data.totals.firstTryTotal} first answers by {name} were right.
                Finished lessons: {data.breakdown?.finishedRight ?? 0} of {data.breakdown?.finishedLessons ?? 0} counted as right.
              </p>
              <p className="text-xs text-muted-foreground">Daily practice uses one fixed day boundary (midnight UTC) so that the chart and the checklist agree. Lesson times below are shown in your local time, so a late evening lesson may appear under the next day.</p>
              {days.length === 0 && <p className="text-sm text-muted-foreground">No practice days have been recorded yet.</p>}
              <ul className="space-y-3">
                {days.map((d) => (
                  <li key={d.day} className="space-y-1 text-sm" data-testid="evidence-day">
                    <div className="flex items-center gap-3">
                      <span className="w-14 shrink-0 text-muted-foreground">{dayLabel(d.at)}</span>
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <span className="block h-full rounded-full bg-primary" style={{ width: (d.total > 0 ? (d.right / d.total) * 100 : 0) + "%" }} />
                      </span>
                      <span className="w-16 shrink-0 text-right">{d.right} of {d.total}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">First answers by {name}: {d.right} of {d.total} right. Finished lessons: {d.finishedRight} of {d.finishedLessons} counted as right.</p>
                  </li>
                ))}
              </ul>
              {days.length === 1 && (
                <p className="text-sm text-muted-foreground">Only one day so far, so there is no change over time to show yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">What {name} did</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {askedAgain && (
                <p className="text-xs text-muted-foreground">Lessons can ask the same question a second time. "Asked again" is that second time, and it does not count toward first-try results.</p>
              )}
              {shown.map((l, i) => <Lesson key={l.id} lesson={l} name={name} open={i === 0} />)}
              {!all && newest.length > shown.length && (
                <Button variant="ghost" size="sm" onClick={() => setAll(true)}>Show all {newest.length} lessons</Button>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
