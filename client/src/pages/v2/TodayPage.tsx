import { useFaithVisibility } from "@/lib/faithVisibility";
/**
 * TodayPage (v2) — home on Ari's Island.
 *
 * Lives at /v2/child/today (see App.tsx). Two reads make the picture:
 *   - GET /api/daily-queue/:childId  what is waiting (the signs)
 *   - GET /api/world/:childId        how the island has grown, treasures, the invitation,
 *                                    and what the challenge flag should do
 * If the world fails, places are drawn from the queue alone. If the queue fails, Ari asks
 * to try again. Never a blank page, never a dead tap.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { useNarration, recordChildSignal } from "@/lib/useNarration";
import {
  CHALLENGE_NOT_NOW, EFFECTS_OFF, EFFECTS_ON, HOME_ALL_DONE, HOME_HELP, HOME_HELP_CHALLENGE, HOME_HOW_TO,
  HOME_LOAD_FAILED, homecomingLine, invitationLine, LESSON_START_FAILED_MESSAGE, signLine, startLine, todayChoicesAnnouncement,
  todayGreeting, treasureInChest, treasureOnIsland, treasurePeek, WELCOME_BACK,
} from "@/lib/childCopy";
import { isOlderKidGrade } from "@shared/grade";
import { apiRequest } from "@/lib/queryClient";
import { effectsMuted, playSound, setEffectsMuted } from "@/lib/playSounds";
import { readGrowth, saveGrowth, takeHomecoming, type GrowthSnapshot } from "@/lib/playMemory";
import { kidSkillName } from "@shared/kidSkillNames";
import { isPlaceSubject, PLACE_SUBJECTS, PLACES, TREE_STAGES, type PlaceSubject } from "@shared/places";
import type { MotivationEvent } from "@shared/play";
import type { DailyQueueItem } from "@shared/schema";
import { AriCub } from "@/components/v2/primitives/AriCub";
import { KidButton } from "@/components/v2/primitives/KidButton";
import { ChallengeRound } from "@/components/v2/World/ChallengeRound";
import { SiblingChallenge, type SiblingHome } from "@/components/v2/World/SiblingChallenge";
import { IslandHome, type HelpTarget } from "@/components/v2/World/IslandHome";
import type { Homecoming, IslandItem, IslandPlace, QueueSection } from "@/components/v2/World/IslandScene";
import { KidPanel } from "@/components/v2/World/KidPanel";
import { QuietHillPanel } from "@/components/v2/World/QuietHillPanel";
import { RestScreen } from "@/components/v2/World/RestScreen";
import { SeaBackdrop } from "@/components/v2/World/Seascape";
import { TreasureChest } from "@/components/v2/World/TreasureChest";
import { SurpriseVisitor, visitorFor, type VisitorKind } from "@/components/v2/World/SurpriseVisitor";
import type { PlayData, WorldData } from "@/components/v2/World/worldTypes";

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

const FAITH_LENS = {
  scripture: "Train up a child in the way he should go.",
  tieIn: "Each small step today is a kind of training. Learning is a long, kind shape.",
};

const HELP_TARGETS: HelpTarget[] = [null, "signs", "gates", "chest", "flag"];

type Overlay = "chest" | "rest" | "quiet-hill" | "challenge" | "sibling" | null;

const snapshotOf = (world: WorldData): GrowthSnapshot =>
  Object.fromEntries(
    world.places.map((p) => [p.subject, { flowers: p.flowers, trees: Object.fromEntries(p.trees.map((t) => [t.skillId, t.stage])) }]),
  );

/** What grew in this place since the island was last seen on this device. */
function growthSince(before: GrowthSnapshot | null, world: WorldData, subject: PlaceSubject): Homecoming {
  const place = world.places.find((p) => p.subject === subject);
  const old = before?.[subject];
  return {
    subject,
    newFlower: !!place && place.flowers > (old?.flowers ?? place.flowers - 1),
    grownSkillIds: new Set(
      (place?.trees ?? [])
        .filter((t) => {
          const was = old?.trees[t.skillId];
          return old && (!was || TREE_STAGES.indexOf(t.stage) > TREE_STAGES.indexOf(was));
        })
        .map((t) => t.skillId),
    ),
  };
}

export default function TodayPage() {
  const { child, isImpersonating, logout } = useAuth();
  const [, navigate] = useLocation();
  const childId = child?.id;
  // Round 8: a light grown-up touch for grade 5 and up, and picture-first sibling
  // answers for a pre-reader. Readers in grades K to 4 see no change; pre-readers in K to 4
  // now get pictures in the star game too.
  // New children default to pre_reader, so grade 5 and up always see the usual tiles
  // (an older child is assumed to read; the stored setting cannot tell default from chosen).
  const olderKid = !!child && isOlderKidGrade(child.grade);
  const preReader = !!child && child.readingStage === "pre_reader" && !olderKid;
  const queryClient = useQueryClient();
  const { speak, speakSequence, isTalking } = useNarration();

  const [line, setLine] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [challengeSource, setChallengeSource] = useState<"flag" | "offer">("flag");
  const [homecoming, setHomecoming] = useState<Homecoming | null>(null);
  const [invitation, setInvitation] = useState<WorldData["invitation"]>(null);
  const [helpTarget, setHelpTarget] = useState<HelpTarget>(null);
  const [muted, setMuted] = useState(effectsMuted);
  const [cameFrom] = useState(takeHomecoming);
  const [visitor, setVisitor] = useState<VisitorKind | null>(null);
  const [visitorSeed, setVisitorSeed] = useState(0);
  const [freshBusy, setFreshBusy] = useState(false);
  const arrivedFor = useRef<string | null>(null);
  const lastLines = useRef<string[]>([]);
  // Once the child has chosen something, Ari does not bring up anything new.
  const busyRef = useRef(false);
  busyRef.current = overlay !== null || opening !== null || retry !== null;

  // Always ask again on arrival: finishing a lesson changes both.
  const queueQuery = useQuery<DailyQueueResponse>({
    queryKey: ["/api/daily-queue", childId], enabled: !!childId, refetchOnMount: "always",
  });
  const worldKey = useMemo(() => ["/api/world", childId], [childId]);
  const worldQuery = useQuery<WorldData>({ queryKey: worldKey, enabled: !!childId, refetchOnMount: "always" });
  const queue = queueQuery.data;
  const faithVisibility = useFaithVisibility();
  const world = worldQuery.data;
  const siblingKey = useMemo(() => ["/api/siblings", childId], [childId]);
  const siblingQuery = useQuery<SiblingHome>({ queryKey: siblingKey, enabled: !!childId, refetchOnMount: "always" });
  const siblingHome = siblingQuery.data;
  const settled = !!queue && !queueQuery.isFetching && !worldQuery.isFetching;

  /** Ari says something, and the words show beside him for the grown up. */
  const say = useCallback(
    (lines: string[], onLine?: (index: number) => void, mode?: "auto" | "replay") => {
      lastLines.current = lines;
      return speakSequence(lines, {
        mode,
        onLine: (i) => {
          setLine(lines[i]);
          onLine?.(i);
        },
      });
    },
    [speakSequence],
  );

  const setPlay = useCallback(
    (play: PlayData) => queryClient.setQueryData<WorldData>(worldKey, (old) => (old ? { ...old, play } : old)),
    [queryClient, worldKey],
  );

  const sendEvent = useCallback(
    async (event: MotivationEvent): Promise<boolean> => {
      try {
        const res = await apiRequest("POST", `/api/world/${childId}/motivation-event`, event);
        const body = (await res.json()) as { recorded: boolean; play: PlayData };
        setPlay(body.play);
        return body.recorded;
      } catch {
        return false; // A missed moment must never get in the child's way.
      }
    },
    [childId, setPlay],
  );

  const waiting = useMemo<IslandItem[]>(
    () =>
      [...(queue?.items ?? [])]
        .sort((a, b) => a.order - b.order)
        .filter((item) => item.status === "PENDING" || item.status === "IN_PROGRESS")
        .map((item) => ({
          id: item.id,
          section: SECTION_MAP[item.type],
          title: kidSkillName(item.skillName, item.subject, item.description),
          skillName: item.skillName,
          subject: item.subject,
        })),
    [queue],
  );

  const places = useMemo<IslandPlace[]>(() => {
    const itemsIn = (subject: PlaceSubject) => waiting.filter((i) => i.section !== "devotional" && i.subject === subject);
    const finishedIn = (subject: PlaceSubject) =>
      (queue?.items ?? []).some((i) => i.subject === subject && i.type !== "DEVOTIONAL" && i.status === "COMPLETED");
    if (world) {
      return world.places.map((p) => ({
        subject: p.subject, name: p.name, growth: { flowerSizes: p.flowerSizes, trees: p.trees }, items: itemsIn(p.subject), finishedToday: finishedIn(p.subject),
      }));
    }
    // The world did not load: draw the places the queue knows about, without growth.
    const known = PLACE_SUBJECTS.filter((s) => (queue?.items ?? []).some((i) => i.subject === s));
    return known.map((subject) => ({ subject, name: PLACES[subject].name, growth: { flowerSizes: [], trees: [] }, items: itemsIn(subject), finishedToday: finishedIn(subject) }));
  }, [world, queue, waiting]);

  const devotional = waiting.find((i) => i.section === "devotional") ?? null;
  const shown = waiting.filter((i) => i.section !== "devotional" && places.some((p) => p.subject === i.subject));
  const showQuietHill = faithVisibility.allowed && (world?.faith.showQuietHill ?? false);
  const first = shown[0] ?? (showQuietHill ? devotional : null);

  // Arrival, once per child per visit: greeting (or what grew while they were away), what
  // is waiting, one invitation, and at most one offer to play the star game.
  useEffect(() => {
    if (!child?.name || !childId || !settled || arrivedFor.current === childId) return;
    arrivedFor.current = childId;

    const lines: string[] = [];
    if (world && cameFrom && isPlaceSubject(cameFrom)) {
      const home = growthSince(readGrowth(childId), world, cameFrom);
      setHomecoming(home);
      lines.push(homecomingLine(PLACES[cameFrom].name, home.grownSkillIds.size > 0));
    } else {
      lines.push(todayGreeting(new Date().getHours(), child.name, olderKid && !!first));
    }
    if (world) saveGrowth(childId, snapshotOf(world));

    if (first) lines.push(todayChoicesAnnouncement(shown.length + (showQuietHill && devotional ? 1 : 0)), HOME_HOW_TO);
    else lines.push(HOME_ALL_DONE);

    const invited = isImpersonating ? null : world?.invitation ?? null;
    if (invited) {
      lines.push(invitationLine(invited.placeName));
      setInvitation(invited);
      void sendEvent({ type: "INVITATION_SHOWN", subject: invited.subject });
    }

    // Round 6: a surprise visitor sometimes comes by after the child comes back from real work.
    if (cameFrom && !isImpersonating) {
      try {
        const key = "neulearn.returns." + childId;
        const n = Number(window.localStorage.getItem(key) ?? "0") + 1;
        window.localStorage.setItem(key, String(n));
        const v = visitorFor(n);
        if (v) {
          setVisitorSeed(n);
          window.setTimeout(() => setVisitor(v), 1800);
        }
      } catch {
        // Storage blocked: no visitor, nothing else changes.
      }
    }

    const moment = cameFrom ? "after_activity" : "home";
    const mayOffer =
      !isImpersonating && !!world && world.play.challenge.available &&
      world.play.effects.offerMoments.includes(moment) && world.play.challenge.offersLeftToday > 0;

    window.setTimeout(() => {
      void say(lines).then(async () => {
        if (!mayOffer || busyRef.current) return;
        // The server has the last word on how often Ari may ask.
        if ((await sendEvent({ type: "CHALLENGE_OFFERED" })) && !busyRef.current) {
          setChallengeSource("offer");
          setOverlay("challenge");
        }
      });
    }, 350);
    // Runs once per arrival. Everything it reads is settled by then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childId, child?.name, settled]);

  const loadFailed = queueQuery.isError && !queue;
  useEffect(() => {
    if (loadFailed) speak(HOME_LOAD_FAILED);
  }, [loadFailed, speak]);

  if (!child || !childId) {
    // useAuth + ProtectedChildRoute handle the redirect; render nothing while it does.
    return null;
  }

  if (loadFailed) {
    return (
      <div className="kp-root fixed inset-0" data-testid="v2-home-error">
        <SeaBackdrop />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6">
          <AriCub mood="think" className="w-56 h-56" />
          <KidButton label="Try again" tone="sun" size="huge" onClick={() => void queueQuery.refetch()} data-testid="v2-home-retry">
            <RotateCcw size={50} strokeWidth={3} aria-hidden />
          </KidButton>
        </div>
      </div>
    );
  }

  if (!queue || (!world && worldQuery.isFetching)) {
    return (
      <div className="kp-root fixed inset-0" data-testid="v2-home-loading">
        <SeaBackdrop />
        <div className="absolute inset-0 flex items-center justify-center">
          <AriCub mood="wave" className="w-56 h-56" />
        </div>
      </div>
    );
  }

  const openLesson = async (key: string, sound: PlaceSubject | null, start: () => Promise<string>) => {
    if (opening) return; // One tap, one lesson.
    setOpening(key);
    setRetry(null);
    if (sound) playSound.place(sound);
    recordChildSignal(childId, "NAV_EVENT", "fluency", { mode: "queue_item_open" });
    try {
      navigate(await start());
    } catch (err) {
      console.error("Failed to start lesson:", err);
      setOpening(null);
      setRetry(() => () => void openLesson(key, sound, start));
      setLine(LESSON_START_FAILED_MESSAGE);
      speak(LESSON_START_FAILED_MESSAGE);
    }
  };

  const openItem = (id: string) => {
    const item = queue.items.find((q) => q.id === id);
    if (!item) return;
    const subject = item.subject && isPlaceSubject(item.subject) ? item.subject : null;
    void openLesson(id, subject, async () => {
      // Atomic server-side start: creates (or resumes) the lesson and links it to the
      // queue item in one call.
      const lessonId =
        item.lessonInstanceId ??
        (await (await apiRequest("POST", `/api/daily-queue/${queue.id}/items/${id}/start-lesson`)).json()).lessonInstanceId;
      if (!lessonId) throw new Error("Lesson did not start");
      return `/v2/child/lesson/${lessonId}?queueId=${queue.id}&queueItemId=${id}`;
    });
  };

  const gateLineFor = (subject: PlaceSubject) =>
    startLine(PLACES[subject].name, (queue?.items ?? []).some((i) => i.subject === subject && i.type !== "DEVOTIONAL" && i.status === "COMPLETED"));
  const openGate = (subject: PlaceSubject) => {
    setLine(gateLineFor(subject));
    void openLesson(subject, subject, async () => {
      const res = await apiRequest("POST", `/api/daily-queue/${queue.id}/areas/${subject}/next`);
      const next = (await res.json()) as { lessonInstanceId: string; queueId: string; itemId: string };
      return `/v2/child/lesson/${next.lessonInstanceId}?queueId=${next.queueId}&queueItemId=${next.itemId}`;
    });
  };

  const help = () => {
    const flagShown = world && world.play.effects.flag !== "hidden";
    void say([...HOME_HELP, ...(flagShown ? [HOME_HELP_CHALLENGE] : [])], (i) => setHelpTarget(HELP_TARGETS[i]), "replay").then(() =>
      setHelpTarget(null),
    );
  };

  const openChest = () => {
    setOverlay("chest");
    playSound.chest();
    void sendEvent({ type: "CHEST_OPENED" });
  };

  const toggleTreasure = async (id: string, placed: boolean) => {
    const treasure = world?.treasures.earned.find((t) => t.id === id);
    if (!treasure) return;
    const mark = (value: boolean) =>
      queryClient.setQueryData<WorldData>(worldKey, (old) =>
        old && {
          ...old,
          treasures: { ...old.treasures, earned: old.treasures.earned.map((t) => (t.id === id ? { ...t, placed: value } : t)) },
        },
      );
    mark(placed);
    playSound.sparkle();
    speak(placed ? treasureOnIsland(treasure.name) : treasureInChest(treasure.name));
    try {
      await apiRequest("POST", `/api/world/${childId}/treasures/${id}/place`, { placed });
    } catch {
      mark(!placed);
    }
  };

  const closeQuietHill = (heard: boolean) => {
    setOverlay(null);
    if (!heard || !devotional) return;
    apiRequest("PATCH", `/api/daily-queue/${queue.id}/items/${devotional.id}`, { status: "COMPLETED" })
      .then(() => queryClient.invalidateQueries({ queryKey: ["/api/daily-queue", childId] }))
      .catch((err) => console.error("Failed to finish Quiet Hill:", err));
  };

  const toggleEffects = () => {
    setEffectsMuted(!muted);
    setMuted(!muted);
    void say([muted ? EFFECTS_ON : EFFECTS_OFF]);
  };

  const closeChallenge = () => {
    setOverlay(null);
    void queryClient.invalidateQueries({ queryKey: worldKey });
  };

  const effects = world?.play.effects;
  const peek = effects?.peekNextTreasure ? world?.treasures.next ?? null : null;

  return (
    <IslandHome
      scene={{
        places,
        quietHill: showQuietHill ? { item: devotional } : null,
        treasures: (world?.treasures.earned ?? []).filter((t) => t.placed),
        ariItemId: first?.id ?? null,
        ariMood: isTalking ? "talk" : homecoming || !first ? "cheer" : "wave",
        invitation: invitation?.subject ?? null,
        homecoming,
        opening,
        highlight: helpTarget === "signs" || helpTarget === "gates" ? helpTarget : null,
        onOpenItem: openItem,
        onHearItem: (item) => void say([signLine(item.title, item.section === "stretch")], undefined, "replay"),
        onOpenGate: openGate,
        onHearGate: (subject) => void say([gateLineFor(subject)], undefined, "replay"),
        onQuietHill: () => setOverlay("quiet-hill"),
        onSeeAll: () => void say([HOME_HOW_TO]),
      }}
      line={line || todayGreeting(new Date().getHours(), child.name, olderKid && !!first)}
      isTalking={isTalking}
      effectsMuted={muted}
      flag={effects?.flag ?? "hidden"}
      peek={peek}
      helpTarget={helpTarget}
      olderKid={olderKid}
      faithLens={faithVisibility.allowed && world?.faith.showLensOnHome ? FAITH_LENS : null}
      onOpenLens={() => void speakSequence([FAITH_LENS.scripture, FAITH_LENS.tieIn])}
      onHearAgain={() => void say(lastLines.current.length ? lastLines.current : [HOME_HOW_TO], undefined, "replay")}
      onToggleEffects={toggleEffects}
      onHelp={help}
      onRest={() => setOverlay("rest")}
      onChest={openChest}
      siblingLook={siblingHome?.available ? siblingHome.look : "hidden"}
      siblingBadge={siblingHome?.current?.state === "invite" || siblingHome?.current?.state === "result"}
      onSibling={() => setOverlay("sibling")}
      onFlag={() => {
        setChallengeSource("flag");
        setOverlay("challenge");
      }}
    >
      {retry && (
        <KidPanel label="Try again" testId="v2-lesson-start-error" mood="think" onClose={() => setRetry(null)}>
          <p className="font-kp font-extrabold text-[26px] leading-tight text-kp-ink">{LESSON_START_FAILED_MESSAGE}</p>
          <KidButton label="Try again" tone="go" size="huge" onClick={retry} data-testid="v2-lesson-start-retry">
            <ArrowRight size={54} strokeWidth={3.2} aria-hidden />
          </KidButton>
        </KidPanel>
      )}
      {overlay === "chest" && (
        <TreasureChest
          earned={world?.treasures.earned ?? []}
          onToggle={(id, placed) => void toggleTreasure(id, placed)}
          onClose={() => {
            setOverlay(null);
            if (peek) void say([treasurePeek(peek.name)]);
          }}
        />
      )}
      {overlay === "quiet-hill" && <QuietHillPanel childId={childId} onClose={closeQuietHill} />}
      {overlay === "sibling" && siblingHome && (
        <SiblingChallenge
          childId={childId}
          home={siblingHome}
          preReader={preReader}
          onClose={() => {
            setOverlay(null);
            void queryClient.invalidateQueries({ queryKey: worldKey });
            void queryClient.invalidateQueries({ queryKey: siblingKey });
          }}
        />
      )}
      {overlay === "challenge" && world && (
        <ChallengeRound
          childId={childId}
          source={challengeSource}
          best={world.play.challenge.best}
          reveal={world.play.effects.treasureReveal}
          preReader={preReader}
          onDecline={() => {
            setOverlay(null);
            void say([CHALLENGE_NOT_NOW]);
            void sendEvent({ type: "CHALLENGE_DECLINED" });
          }}
          onClose={closeChallenge}
        />
      )}
      {visitor && !overlay && (
        <SurpriseVisitor kind={visitor} seed={visitorSeed} onClose={() => setVisitor(null)} />
      )}
      {isImpersonating && queue && waiting.length === 0 && !overlay && (
        <button
          type="button"
          disabled={freshBusy}
          data-testid="parent-fresh-queue"
          onClick={async () => {
            setFreshBusy(true);
            try {
              await apiRequest("POST", "/api/daily-queue/" + childId + "/regenerate", {});
              await queryClient.invalidateQueries({ queryKey: ["/api/daily-queue"] });
              await queryClient.invalidateQueries({ queryKey: worldKey });
            } finally {
              setFreshBusy(false);
            }
          }}
          className="absolute bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-white px-6 py-3 text-base font-semibold text-kp-ink shadow-lg border-2 border-kp-ink/20"
        >
          {freshBusy ? "Making a fresh set..." : "Make a fresh set for today"}
        </button>
      )}
      {overlay === "rest" && (
        <RestScreen
          onWake={() => {
            setOverlay(null);
            void say([WELCOME_BACK]);
          }}
          onSwitchChild={
            isImpersonating
              ? undefined
              : () => {
                  void logout().then(() => navigate("/child/login"));
                }
          }
        />
      )}
    </IslandHome>
  );
}
