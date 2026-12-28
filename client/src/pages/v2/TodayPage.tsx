/**
 * TodayPage (v2) — production wiring of the TodayCub component.
 *
 * Lives at /v2/child/today (see App.tsx). Fetches the kid's daily queue from the
 * existing `/api/daily-queue/:childId` endpoint and renders the v2 Today screen.
 *
 * Currently routes EVERY logged-in child through the Cub register because that's the
 * register we've shipped first. When the Wise register lands, switch on grade.
 *
 * TODO: faith mode + currency totals come from settings + reward_state — fetch those
 * once the new endpoints are wired through. For now we show sensible defaults so the
 * son-test alpha can run.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/useAuth";
import { useNarration, recordChildSignal } from "@/lib/useNarration";
import { todayGreeting, todayChoicesAnnouncement, LESSON_START_FAILED_MESSAGE } from "@/lib/childCopy";
import { TodayCub, DEFAULT_QUEUE_ICONS, type TodayQueueItem } from "@/components/v2/TodayCub";
import { kidSkillName } from "@shared/kidSkillNames";
import { TodayCompleteState } from "@/components/v2/primitives/TodayCompleteState";
import { apiRequest } from "@/lib/queryClient";
import type { QueueSection } from "@/components/v2/primitives/QueueCard";

interface DailyQueueItem {
  id: string;
  // Server's DailyQueueItem (shared/schema.ts) calls this field `type`, not
  // `section` — this previously read the wrong key, so every real (non-demo)
  // queue item resolved an undefined section/icon. Found while wiring Slice 1's
  // narrated Today screen to real data; fixed here rather than left for later.
  type: "CORE_LEARNING" | "SPIRAL_REVIEW" | "APPLY" | "DEVOTIONAL" | "STRETCH";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED";
  skillName?: string;
  description?: string;
  subject?: string;
  lessonInstanceId: string | null;
  estimatedMinutes: number;
  title: string;
  subtitle?: string;
}

interface DailyQueueResponse {
  id: string;
  childId: string;
  date: string;
  items: DailyQueueItem[];
}

const SECTION_MAP: Record<DailyQueueItem["type"], QueueSection> = {
  CORE_LEARNING: "core",
  SPIRAL_REVIEW: "review",
  APPLY: "apply",
  DEVOTIONAL: "devotional",
  STRETCH: "stretch",
};

export default function TodayPage() {
  const { child, isImpersonating } = useAuth();
  const [, navigate] = useLocation();
  const childId = child?.id;
  const queryClient = useQueryClient();
  const { speak } = useNarration();
  const greetedFor = useRef<string | null>(null);
  const [openingItemId, setOpeningItemId] = useState<string | null>(null);
  const [lessonError, setLessonError] = useState<{ itemId: string; message: string } | null>(null);

  const { data: queueData, isLoading } = useQuery<DailyQueueResponse>({
    queryKey: ["/api/daily-queue", childId],
    enabled: !!childId,
  });

  // Parent-only: regenerate the daily queue when everything's done. Hits the
  // existing /api/daily-queue/:childId/regenerate endpoint (parent session only —
  // it'll reject if a kid session somehow tries it).
  const regenerateMutation = useMutation({
    mutationFn: async () => {
      if (!childId) throw new Error("no child");
      const res = await apiRequest("POST", `/api/daily-queue/${childId}/regenerate`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-queue"] });
    },
  });

  const queue: TodayQueueItem[] = useMemo(() => {
    if (!queueData) return [];
    return queueData.items
      .filter((item) => item.status !== "COMPLETED" && item.status !== "SKIPPED")
      .map((item): TodayQueueItem => {
        const section = SECTION_MAP[item.type];
        // Kid-facing title. For a skilled card this is the warm kid name (so both the
        // visible title and TodayCub's speaker read-aloud, which speaks title +
        // subtitle, use it). Devotional items have no skillName, so kidSkillName falls
        // back to the server-provided devotional title.
        return {
          id: item.id,
          section,
          title: kidSkillName(item.skillName, item.subject, item.title || item.description),
          subtitle: item.subtitle ?? subtitleForSection(section, item.skillName),
          minutes: item.estimatedMinutes ?? 10,
          icon: DEFAULT_QUEUE_ICONS[section],
          subject: item.subject,
          hasAudio: true,
        };
      });
  }, [queueData]);

  // Auto-narrate the greeting, then briefly announce today's choices, once per
  // child per screen-load — the Elijah check (BUILD-PLAN.md Slice 1) requires
  // narration to fire on the home screen exactly like it does on login and
  // inside the lesson. The greeting string is left untouched so it keeps
  // matching the pre-warmed audio-cache key; the choices announcement is new
  // copy that narrates over the cache miss / browser-TTS fallback path.
  useEffect(() => {
    if (!child?.name || isLoading) return;
    const key = child.id;
    if (greetedFor.current === key) return;
    greetedFor.current = key;
    const t1 = window.setTimeout(() => speak(todayGreeting(new Date().getHours(), child.name)), 400);
    const t2 = window.setTimeout(() => speak(todayChoicesAnnouncement(queue.length)), 2800);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [child?.id, child?.name, isLoading, queue.length, speak]);

  if (!child) {
    // useAuth + ProtectedChildRoute handle the redirect; render nothing while it does.
    return null;
  }

  if (isLoading) {
    return (
      <div className="bg-nl-canvas min-h-[100dvh] flex items-center justify-center">
        <p className="font-nl-display italic text-[20px] text-nl-ink-secondary">Loading today's path…</p>
      </div>
    );
  }

  const handleQueueItemClick = (id: string) => {
    // Ignore taps while a lesson is already starting — guards against the
    // double-tap race the gentle-error banner would otherwise have to untangle.
    if (!queueData || openingItemId) return;
    const item = queueData.items.find((q) => q.id === id);
    if (!item) return;

    if (childId) {
      recordChildSignal(childId, "NAV_EVENT", "fluency", { mode: "queue_item_open" });
    }

    const queueParams = `queueId=${queueData.id}&queueItemId=${item.id}`;

    if (item.lessonInstanceId) {
      navigate(`/v2/child/lesson/${item.lessonInstanceId}?${queueParams}`);
      return;
    }

    setLessonError(null);
    setOpeningItemId(item.id);
    startLessonForQueueItem(queueData.id, item.id)
      .then((lessonInstanceId) => {
        navigate(`/v2/child/lesson/${lessonInstanceId}?${queueParams}`);
      })
      .catch((err) => {
        console.error("Failed to start lesson:", err);
        setOpeningItemId(null);
        setLessonError({ itemId: item.id, message: LESSON_START_FAILED_MESSAGE });
        speak(LESSON_START_FAILED_MESSAGE);
      });
  };

  const handleRetryLesson = () => {
    if (!queueData || !lessonError) return;
    const item = queueData.items.find((q) => q.id === lessonError.itemId);
    if (!item) {
      setLessonError(null);
      return;
    }
    setLessonError(null);
    handleQueueItemClick(item.id);
  };

  const handleSaveForLater = (queueItemId: string) => {
    if (!queueData) return;
    apiRequest("PATCH", `/api/daily-queue/${queueData.id}/items/${queueItemId}`, {
      status: "SKIPPED",
      skipReason: "saved_for_later",
    }).catch((err) => console.error("Failed to save for later:", err));
  };

  const handleStuck = () => {
    // No active lesson on Today — best we can do is offer a break.
    alert("Need help? Open any card and tap 'I'm stuck' inside the lesson.");
  };

  const handleBreak = () => {
    navigate("/child/login");
  };

  // queue is already filtered to non-completed/non-skipped items; if it's empty,
  // the kid finished everything for today (or the queue never had anything).
  // Render a celebratory closure state instead of an empty card grid.
  const emptyState = (
    <TodayCompleteState
      parentMode={isImpersonating}
      onRegenerate={() => regenerateMutation.mutate()}
      regenerating={regenerateMutation.isPending}
    />
  );

  return (
    <>
      {lessonError && (
        <div
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[92%] max-w-md"
          data-testid="v2-lesson-start-error"
        >
          <div className="bg-nl-raised rounded-3xl shadow-xl border border-black/10 p-5 flex flex-col items-center gap-4 text-center">
            <p className="font-nl-reading text-[18px] text-nl-ink">{lessonError.message}</p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleRetryLesson}
                className="min-w-[48px] min-h-[48px] px-5 py-3 rounded-full bg-nl-amber-500 text-white font-nl-body font-bold"
                data-testid="v2-lesson-start-retry"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={() => setLessonError(null)}
                className="min-w-[48px] min-h-[48px] px-5 py-3 rounded-full bg-nl-canvas border border-black/10 font-nl-body font-bold"
                data-testid="v2-lesson-start-dismiss"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      <TodayCub
        childName={child.name ?? "friend"}
        currencies={{ depth: 0, explore: 0, comeback: 0 }}
        queue={queue}
        laterShelf={[]}
        swapsRemaining={3}
        faithLens={{
          scripture: "Train up a child in the way he should go.",
          tieIn: "Each small step today is a kind of training. Learning is a long, kind shape.",
        }}
        faithMode="subtle"
        onQueueItemClick={handleQueueItemClick}
        onSaveForLater={handleSaveForLater}
        onStuck={handleStuck}
        onBreak={handleBreak}
        openingItemId={openingItemId}
        emptyState={emptyState}
      />
    </>
  );
}

function subtitleForSection(section: QueueSection, skillName?: string): string {
  switch (section) {
    case "core":
      return (skillName ?? "").startsWith("digraph_") ? "Listen for these letter pairs" : "A new skill today";
    case "review":
      return "Quick warm-up — you've got this";
    case "apply":
      return "Try this in real life";
    case "devotional":
      return "A short scripture and a quiet question";
    case "stretch":
      return "A bonus challenge, only if you want more";
  }
}

// Atomic server-side start: creates (or resumes) the lesson and links
// lessonInstanceId onto the queue item in one call, instead of the client
// juggling PATCH + generate + PATCH itself.
async function startLessonForQueueItem(queueId: string, itemId: string): Promise<string> {
  const res = await apiRequest("POST", `/api/daily-queue/${queueId}/items/${itemId}/start-lesson`);
  const body = await res.json();
  if (!body?.lessonInstanceId) {
    throw new Error("Lesson did not start");
  }
  return body.lessonInstanceId;
}
