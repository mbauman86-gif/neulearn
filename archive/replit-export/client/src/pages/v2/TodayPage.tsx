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
import { useMemo } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/useAuth";
import { TodayCub, DEFAULT_QUEUE_ICONS, type TodayQueueItem } from "@/components/v2/TodayCub";
import { apiRequest } from "@/lib/queryClient";
import type { QueueSection } from "@/components/v2/primitives/QueueCard";

// Matches the actual shape returned by /api/daily-queue/:childId
interface DailyQueueItem {
  id: string;
  type: "CORE_LEARNING" | "SPIRAL_REVIEW" | "APPLY" | "DEVOTIONAL";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED";
  skillId?: string;
  skillName?: string;
  subject?: string;
  description?: string;
  lessonInstanceId?: string;
  estimatedMinutes: number;
  order?: number;
}

interface DailyQueueResponse {
  id: string;
  childId: string;
  date: string;
  items: DailyQueueItem[];
}

const TYPE_TO_SECTION: Record<DailyQueueItem["type"], QueueSection> = {
  CORE_LEARNING: "core",
  SPIRAL_REVIEW: "review",
  APPLY: "apply",
  DEVOTIONAL: "devotional",
};

export default function TodayPage() {
  const { child } = useAuth();
  const [, navigate] = useLocation();
  const childId = child?.id;

  const { data: queueData, isLoading } = useQuery<DailyQueueResponse>({
    queryKey: ["/api/daily-queue", childId],
    enabled: !!childId,
  });

  const queue: TodayQueueItem[] = useMemo(() => {
    if (!queueData) return [];
    return queueData.items
      .filter((item) => item.status !== "COMPLETED" && item.status !== "SKIPPED")
      .map((item): TodayQueueItem => {
        const section = TYPE_TO_SECTION[item.type] ?? "core";
        return {
          id: item.id,
          section,
          title: friendlyTitleForSkill(item.skillName) || item.description || "Today's lesson",
          subtitle: item.description ?? subtitleForSection(section, item.skillName),
          minutes: item.estimatedMinutes ?? 10,
          icon: DEFAULT_QUEUE_ICONS[section],
          hasAudio: true,
        };
      });
  }, [queueData]);

  if (!child) {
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
    if (!queueData) return;
    const item = queueData.items.find((q) => q.id === id);
    if (!item) return;

    const queueParams = `queueId=${queueData.id}&queueItemId=${item.id}`;

    if (item.lessonInstanceId) {
      navigate(`/v2/child/lesson/${item.lessonInstanceId}?${queueParams}`);
    } else if (childId) {
      generateAndOpenLesson(item, childId, queueData.id, navigate).catch((err) => {
        console.error("Failed to generate lesson:", err);
      });
    }
  };

  const handleSaveForLater = (queueItemId: string) => {
    if (!queueData) return;
    apiRequest("PATCH", `/api/daily-queue/${queueData.id}/items/${queueItemId}`, {
      status: "SKIPPED",
      skipReason: "saved_for_later",
    }).catch((err) => console.error("Failed to save for later:", err));
  };

  const handleStuck = () => {
    alert("Need help? Open any card and tap 'I'm stuck' inside the lesson.");
  };

  const handleBreak = () => {
    navigate("/child/login");
  };

  return (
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
    />
  );
}

function friendlyTitleForSkill(skillName: string | undefined | null): string {
  if (!skillName) return "";
  if (skillName.startsWith("digraph_")) {
    const d = skillName.replace("digraph_", "");
    return `Sounds in words: ${d}`;
  }
  if (skillName === "sight_words_first_25") return "Sight words you'll see everywhere";
  // Title-case the snake_case skill name
  return skillName.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function subtitleForSection(section: QueueSection, skillName: string | undefined | null): string {
  switch (section) {
    case "core":
      return skillName?.startsWith("digraph_") ? "Listen for these letter pairs" : "A new skill today";
    case "review":
      return "Quick warm-up — you've got this";
    case "apply":
      return "Try this in real life";
    case "devotional":
      return "A short scripture and a quiet question";
  }
}

async function generateAndOpenLesson(
  item: DailyQueueItem,
  childId: string,
  queueId: string,
  navigate: (path: string) => void,
): Promise<void> {
  // Mark the queue item IN_PROGRESS immediately so re-tapping resumes rather than regenerates
  await apiRequest("PATCH", `/api/daily-queue/${queueId}/items/${item.id}`, {
    status: "IN_PROGRESS",
  }).catch(() => {});

  const res = await apiRequest("POST", "/api/adaptive/lessons/generate", {
    childId,
    skillId: item.skillId,
    subject: item.subject,
    skillName: item.skillName,
  });
  if (!res.ok) {
    console.error("Lesson generation failed:", res.status, await res.text().catch(() => ""));
    return;
  }
  const lesson = await res.json();
  if (lesson?.id) {
    // Store the lessonInstanceId on the queue item so future taps resume this lesson
    await apiRequest("PATCH", `/api/daily-queue/${queueId}/items/${item.id}`, {
      status: "IN_PROGRESS",
      lessonInstanceId: lesson.id,
    }).catch(() => {});

    navigate(`/v2/child/lesson/${lesson.id}?queueId=${queueId}&queueItemId=${item.id}`);
  }
}
