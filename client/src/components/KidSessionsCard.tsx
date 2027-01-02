import { useQuery } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type SessionWeek = { weekStart: string; label: string; sessions: number; current: boolean };
type Summary = { childId: string; sessionsThisWeek: number; weeks: SessionWeek[]; gapMinutes: number };

const sessionWord = (n: number) => (n === 1 ? "1 session" : n + " sessions");

/**
 * Kid sessions per child (NL-11 step 2). Neutral wording: counts only, no streaks,
 * no targets and no comparisons between children.
 */
export default function KidSessionsCard({ childId, childName }: { childId: string; childName: string }) {
  const { data, isLoading, isError } = useQuery<Summary>({
    queryKey: ["/api/parent/children/" + childId + "/sessions"],
  });

  return (
    <Card data-testid={"card-kid-sessions-" + childId}>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-primary" />
          {childName}'s sessions
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading sessions...</p>
        ) : isError || !data ? (
          <p className="text-sm text-muted-foreground">Sessions could not be loaded right now.</p>
        ) : (
          <div className="space-y-3">
            <p className="text-base" data-testid={"text-sessions-this-week-" + childId}>
              Sessions this week: <span className="font-semibold">{data.sessionsThisWeek}</span>
            </p>
            <div>
              <p className="text-sm text-muted-foreground mb-2">Last 4 weeks</p>
              <ul className="space-y-1">
                {data.weeks.map((w) => (
                  <li
                    key={w.weekStart}
                    className="flex items-center justify-between text-sm"
                    data-testid={"row-sessions-week-" + childId + "-" + w.weekStart}
                  >
                    <span>{w.label}</span>
                    <span className="font-medium">{sessionWord(w.sessions)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs text-muted-foreground">
              A session is a stretch of play, such as starting a lesson or activity, answering a question, or
              playing a challenge. Play after {data.gapMinutes} minutes away starts a new session. Time a parent
              spends viewing as {childName} is not counted. Weeks run Monday to Sunday.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
