/**
 * SiblingChallenge: friendly challenges between siblings in the same family.
 * Race: each child plays their own level, and each is compared with their own best.
 * Team: both children's finished activities fill a shared island goal.
 * No timers, no leaderboards, no free text. Cheers are four preset pictures.
 */
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Volume2, X } from "lucide-react";
import { optionAnswerMatches, questionOptions } from "@shared/answerMatch";
import { CHEERS, type CheerId, type SiblingKind } from "@shared/sibling";
import type { Countables } from "@shared/countables";
import type { NewTreasure } from "@shared/treasures";
import { apiRequest } from "@/lib/queryClient";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import { CHALLENGE_NEXT, CHALLENGE_STAR, treasureLine } from "@/lib/childCopy";
import { AnswerTiles } from "../primitives/AnswerTiles";
import { AriCub } from "../primitives/AriCub";
import { CelebrationShow } from "../primitives/Celebration";
import { CountingObjects } from "../primitives/CountingObjects";
import { KidButton } from "../primitives/KidButton";
import { StarRow } from "../primitives/StarRow";
import { TreasureArt } from "../art/TreasureArt";
import { answerPictureMode } from "../art/Pictures";
import { KP } from "@/lib/kpColors";
import { CheerArt, RaceArt, SiblingArt, TeamArt } from "../art/SiblingArt";
import { KidPanel } from "./KidPanel";
import { SeaBackdrop } from "./Seascape";

export interface SiblingHome {
  available: boolean;
  look: "hidden" | "quiet" | "normal" | "glowing" | "big-glowing";
  siblings: Array<{ id: string; name: string }>;
  current: null | {
    id: string;
    kind: SiblingKind;
    siblingName: string;
    state: "invite" | "my-turn" | "waiting" | "result" | "team";
    startedBySibling: boolean;
  };
}

interface Round {
  id: string;
  questions: Array<{
    questionId: string; prompt: string; type: string; options: string[]; correctAnswer: string | number;
    countables?: Countables;
  }>;
  best: number;
  total: number;
  finished: boolean;
}

interface Result {
  id: string;
  kind: SiblingKind;
  status: string;
  siblingName: string;
  me: { name: string; played: boolean; score: number | null; best: number | null };
  sibling: { name: string; played: boolean; score: number | null; best: number | null };
  outcome: "won" | "tie" | "other-ahead" | "team-done" | "pending" | "not-finished" | "parent-played";
  team: null | { goal: number; total: number; mine: number; theirs: number };
  treasures: NewTreasure[];
  cheersFromSibling: CheerId[];
  myCheer: CheerId | null;
  canCheer: boolean;
}

type Screen = "loading" | "menu" | "round" | "result" | "failed";

export interface SiblingChallengeProps {
  readonly childId: string;
  readonly home: SiblingHome;
  /** Round 8: the viewing child's own reading stage. Picture-first answers for a pre-reader. */
  readonly preReader?: boolean;
  readonly onClose: () => void;
}

const cheerSpoken = (id: CheerId) => CHEERS.find((c) => c.id === id)?.spoken ?? "a cheer";

export function siblingResultLine(r: Result): string {
  const sib = r.siblingName;
  switch (r.outcome) {
    case "won": return `You did it! You beat your best by more than ${sib}. You earned a treasure and a little extra!`;
    case "tie": return `It's a tie! You and ${sib} both did great. You each earned a treasure!`;
    case "other-ahead": return `Great playing! ${sib} got further past their own best this time. You earned a treasure for playing!`;
    case "team-done": return `You and ${sib} filled the team goal together! You each earned a treasure!`;
    case "not-finished": return "This challenge is resting now. You can start a new one!";
    case "parent-played": return "Great playing! You earned this for playing.";
    default:
      if (r.kind === "team") return `You and ${sib} are a team! Finish activities to fill the team goal together.`;
      return `You finished your stars! ${sib} can play when they are ready.`;
  }
}

export function siblingInviteLine(home: SiblingHome): string {
  const cur = home.current;
  const name = cur?.siblingName ?? home.siblings[0]?.name ?? "your brother or sister";
  if (!cur) return `Want to play with ${name}? Pick a race or a team!`;
  if (cur.state === "invite") return `${name} wants to play a ${cur.kind === "team" ? "team challenge" : "race"} with you! Tap the check to play.`;
  if (cur.state === "waiting") return `You finished your stars! ${name} can play when they are ready.`;
  if (cur.state === "team") return `You and ${name} are a team! Finish activities to fill the team goal together.`;
  if (cur.state === "result") return `Your challenge with ${name} is done! Tap the check to see.`;
  return `Want to play with ${name}? Tap the check to play.`;
}

export function SiblingChallenge({ childId, home, preReader = false, onClose }: SiblingChallengeProps) {
  const { speak, speakSequence, stop, isTalking } = useNarration();
  const [screen, setScreen] = useState<Screen>("loading");
  const [challenge, setChallenge] = useState<{ id: string; kind: SiblingKind } | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<{ answer: string; right: boolean } | null>(null);
  const [stars, setStars] = useState(0);
  const [busy, setBusy] = useState(false);
  const answers = useRef<Array<{ questionId: string; answer: string }>>([]);
  const timer = useRef<number>();
  const siblingName = home.current?.siblingName ?? home.siblings[0]?.name ?? "your brother or sister";

  const fail = () => {
    setScreen("failed");
    speak("The challenge is resting. Let's try it later.");
  };

  const showResult = async (id: string) => {
    const r: Result = await (await apiRequest("GET", `/api/siblings/${childId}/challenges/${id}`)).json();
    setResult(r);
    setScreen("result");
    const cheers = r.cheersFromSibling.map((c) => `${r.siblingName} sent you ${cheerSpoken(c)}!`);
    void speakSequence([siblingResultLine(r), ...r.treasures.map((t) => treasureLine(t.name, t.isSparkle)), ...cheers]);
  };

  const playRace = async (id: string) => {
    const res = await apiRequest("POST", `/api/siblings/${childId}/challenges/${id}/play`, {});
    const r: Round = await res.json();
    if (r.finished) return showResult(id);
    answers.current = [];
    setIndex(0);
    setStars(0);
    setPicked(null);
    setRound(r);
    setScreen("round");
  };

  // Open on whatever is waiting.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const cur = home.current;
        if (!cur) {
          setScreen("menu");
          speak(siblingInviteLine(home));
        } else if (cur.state === "result" || cur.state === "waiting" || cur.state === "team") {
          await showResult(cur.id);
        } else {
          setChallenge({ id: cur.id, kind: cur.kind });
          setScreen("menu");
          speak(siblingInviteLine(home));
        }
      } catch {
        if (live) fail();
      }
    })();
    return () => {
      live = false;
      window.clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startKind = async (kind: SiblingKind) => {
    if (busy) return;
    setBusy(true);
    try {
      let id = challenge?.id;
      let realKind = challenge?.kind ?? kind;
      if (!id) {
        const sib = home.siblings[0];
        if (!sib) return fail();
        const started = await (await apiRequest("POST", `/api/siblings/${childId}/challenges`, { siblingId: sib.id, kind })).json();
        id = started.id as string;
        realKind = started.kind as SiblingKind;
      }
      setChallenge({ id: id!, kind: realKind });
      if (realKind === "team") await showResult(id!);
      else await playRace(id!);
    } catch {
      fail();
    } finally {
      setBusy(false);
    }
  };

  const accept = async () => {
    if (!challenge) return;
    if (challenge.kind === "team") await showResult(challenge.id);
    else {
      setBusy(true);
      try {
        await playRace(challenge.id);
      } catch {
        fail();
      } finally {
        setBusy(false);
      }
    }
  };

  const question = round?.questions[index];
  useEffect(() => {
    if (screen === "round" && question) speak(question.prompt);
  }, [screen, question, speak]);

  const finish = async (roundId: string) => {
    const send = async () => (await apiRequest("POST", `/api/siblings/${childId}/challenges/${roundId}/finish`, { answers: answers.current })).json();
    try {
      const r: Result = await send().catch(send);
      setResult(r);
      setScreen("result");
      playSound.finish();
      void speakSequence([siblingResultLine(r), ...r.treasures.map((t) => treasureLine(t.name, t.isSparkle))]);
    } catch {
      fail();
    }
  };

  const pick = (answer: string) => {
    if (!round || !question || picked) return;
    const right = optionAnswerMatches(answer, question.correctAnswer, questionOptions(question));
    answers.current.push({ questionId: question.questionId, answer });
    setPicked({ answer, right });
    stop();
    const isLast = index === round.questions.length - 1;
    if (right) {
      setStars((n) => n + 1);
      playSound.right();
      speak(CHALLENGE_STAR);
    } else {
      playSound.tryAgain();
      if (!isLast) speak(CHALLENGE_NEXT);
    }
    timer.current = window.setTimeout(() => {
      if (isLast) void finish(round.id);
      else {
        setPicked(null);
        setIndex((i) => i + 1);
      }
    }, 1900);
  };

  const sendCheer = async (cheer: CheerId) => {
    if (!result || busy) return;
    setBusy(true);
    try {
      const r: Result = await (await apiRequest("POST", `/api/siblings/${childId}/challenges/${result.id}/cheer`, { cheer })).json();
      setResult(r);
      playSound.right();
      speak(`You sent ${r.siblingName} ${cheerSpoken(cheer)}!`);
    } catch {
      speak("The cheer is resting. Let's try it later.");
    } finally {
      setBusy(false);
    }
  };

  if (screen === "failed") {
    return (
      <KidPanel label="Sibling challenge" testId="v2-sibling-failed">
        <p className="font-kp font-extrabold text-[26px] text-kp-ink">The challenge is resting. Let's try it later.</p>
        <KidButton label="Back to the island" tone="go" size="huge" onClick={onClose}>
          <ArrowRight size={52} strokeWidth={3.2} aria-hidden />
        </KidButton>
      </KidPanel>
    );
  }

  if (screen === "loading") return null;

  if (screen === "menu") {
    const invited = !!challenge;
    const kind = challenge?.kind;
    return (
      <KidPanel label="Sibling challenge" testId="v2-sibling-menu" mood={isTalking ? "talk" : "wave"}>
        <div className="flex items-end gap-3">
          <div className="h-24 w-24 shrink-0"><SiblingArt /></div>
          <p className="max-w-[280px] text-left font-kp font-extrabold text-[24px] leading-tight text-kp-ink">{siblingInviteLine(home)}</p>
        </div>
        {invited ? (
          <div className="flex items-center gap-10">
            <KidButton label="Not now" size="huge" onClick={onClose} data-testid="v2-sibling-not-now">
              <X size={50} strokeWidth={3.2} aria-hidden />
            </KidButton>
            <div className="flex items-center gap-3">
              <div className="h-20 w-20" aria-hidden>{kind === "team" ? <TeamArt /> : <RaceArt />}</div>
              <KidButton label={kind === "team" ? "Join the team" : "Yes, play"} tone="go" size="huge" disabled={busy} onClick={() => void accept()} data-testid="v2-sibling-accept">
                <Check size={56} strokeWidth={3.6} aria-hidden />
              </KidButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
            <button type="button" onClick={() => void startKind("race")} disabled={busy} aria-label={`Race with ${siblingName}`}
              className="flex w-36 flex-col items-center gap-1 rounded-[28px] bg-white p-3 shadow-md border-b-[6px] border-kp-sand-deep active:translate-y-1" data-testid="v2-sibling-race">
              <div className="h-24 w-24"><RaceArt /></div>
              <span className="font-kp font-extrabold text-[20px] text-kp-ink">Race</span>
            </button>
            <button type="button" onClick={() => void startKind("team")} disabled={busy} aria-label={`Team up with ${siblingName}`}
              className="flex w-36 flex-col items-center gap-1 rounded-[28px] bg-white p-3 shadow-md border-b-[6px] border-kp-sand-deep active:translate-y-1" data-testid="v2-sibling-team">
              <div className="h-24 w-24"><TeamArt /></div>
              <span className="font-kp font-extrabold text-[20px] text-kp-ink">Team</span>
            </button>
            <KidButton label="Not now" size="large" onClick={onClose} className="self-center" data-testid="v2-sibling-not-now">
              <X size={40} strokeWidth={3.2} aria-hidden />
            </KidButton>
          </div>
        )}
      </KidPanel>
    );
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-kp-sky" role="dialog" aria-modal="true" aria-label="Sibling challenge" data-testid="v2-sibling-screen">
      <div className="fixed inset-0"><SeaBackdrop calm /></div>
      {screen === "round" && round && (
        <div className="relative min-h-[100dvh] flex flex-col items-center gap-5 px-4 py-4">
          <div className="flex w-full max-w-5xl flex-col-reverse items-center justify-between sm:flex-row sm:items-end sm:gap-2">
            <AriCub mood={picked?.right ? "cheer" : isTalking ? "talk" : "idle"} className="hidden sm:block w-28 h-28" />
            <StarRow filled={stars} total={round.total} best={round.best} />
            <KidButton label="Stop playing" onClick={onClose} className="self-end sm:self-start" data-testid="v2-sibling-leave">
              <X size={32} strokeWidth={3} aria-hidden />
            </KidButton>
          </div>
          {question && (
            <div className="flex flex-1 w-full flex-col items-center justify-center gap-6 pb-6" data-testid="v2-sibling-question" data-index={index}>
              <div className="flex items-center gap-4 rounded-[36px] bg-kp-cream px-5 py-4 shadow-md max-w-3xl">
                <KidButton label="Hear the question again" tone="speaker" onClick={() => speak(question.prompt, "replay")}>
                  <Volume2 size={32} strokeWidth={2.6} aria-hidden />
                </KidButton>
                <p className="font-kp-learn font-bold text-[26px] sm:text-[36px] leading-tight text-kp-ink">{question.prompt}</p>
              </div>
              {preReader && question.countables && <CountingObjects countables={question.countables} />}
              <AnswerTiles
                key={question.questionId}
                options={questionOptions(question)}
                missed={picked && !picked.right ? [picked.answer] : []}
                right={picked ? (picked.right ? picked.answer : questionOptions(question).find((o) => optionAnswerMatches(o, question.correctAnswer, questionOptions(question))) ?? null) : null}
                together={null}
                reading={null}
                pictureMode={answerPictureMode(questionOptions(question), preReader)}
                bigTargets={false}
                disabled={picked !== null}
                onPick={pick}
              />
            </div>
          )}
        </div>
      )}
      {screen === "result" && result && (
        <div className="relative min-h-[100dvh] flex flex-col items-center justify-center gap-4 px-4 py-6 text-center" data-testid="v2-sibling-result" data-outcome={result.outcome} data-kind={result.kind}>
          {(result.outcome === "won" || result.outcome === "tie" || result.outcome === "team-done" || result.outcome === "other-ahead") && (
            <CelebrationShow kind={result.outcome === "other-ahead" ? "petals" : "lanterns"} edges />
          )}
          <p className="relative max-w-2xl rounded-[36px] bg-kp-cream px-8 py-3 font-kp font-extrabold text-[26px] sm:text-[34px] leading-tight text-kp-ink shadow-md" data-testid="v2-sibling-result-line">
            {siblingResultLine(result)}
          </p>

          {result.kind === "race" ? (
            <div className="relative flex flex-col gap-3 sm:flex-row sm:gap-8">
              {[result.me, result.sibling].map((side, i) => (
                <div key={i} className="flex flex-col items-center rounded-[28px] bg-white/80 px-4 pb-3 pt-2 shadow" data-testid={i === 0 ? "v2-sibling-me" : "v2-sibling-them"}>
                  <span className="font-kp font-extrabold text-[22px] text-kp-ink">{side.name}</span>
                  {side.played ? (
                    <div className="scale-75 origin-top -mb-6"><StarRow filled={side.score ?? 0} total={5} best={side.best ?? 0} /></div>
                  ) : (
                    <span className="py-4 font-kp font-bold text-[20px] text-kp-ink/70">Not played yet</span>
                  )}
                </div>
              ))}
            </div>
          ) : result.team && (
            <div className="relative flex flex-col items-center gap-2 rounded-[28px] bg-white/80 px-6 py-4 shadow" data-testid="v2-sibling-team-goal" data-total={result.team.total}>
              <div className="flex gap-3">
                {Array.from({ length: result.team.goal }, (_, i) => (
                  <svg key={i} viewBox="0 0 100 100" className="h-16 w-16 sm:h-20 sm:w-20" aria-hidden data-filled={i < result.team!.total}><path d="M50 8 L62 36 L92 39 L69 58 L76 88 L50 72 L24 88 L31 58 L8 39 L38 36Z" fill={i < result.team!.total ? KP.sun : KP.white} stroke={i < result.team!.total ? KP["sun-deep"] : KP["sand-deep"]} strokeWidth="7" strokeLinejoin="round" /></svg>
                ))}
              </div>
              <span className="font-kp font-extrabold text-[22px] text-kp-ink">{result.team.total} of {result.team.goal}</span>
            </div>
          )}

          <div className="relative flex items-end justify-center gap-4">
            <AriCub mood="cheer" className="w-28 h-28 sm:w-44 sm:h-44" />
            {result.treasures.map((t, i) => (
              <div key={`${t.id}-${i}`} className="h-28 w-28 rounded-full bg-kp-sun-light p-4 animate-kp-pop sm:h-40 sm:w-40" data-testid={`v2-sibling-treasure-${t.id}`}>
                <TreasureArt id={t.id} sparkles={t.isSparkle ? 3 : 0} />
              </div>
            ))}
            {result.cheersFromSibling.map((c) => (
              <div key={c} className="flex flex-col items-center" data-testid={`v2-sibling-cheer-received-${c}`}>
                <div className="h-24 w-24 rounded-full bg-white p-3 shadow animate-kp-bounce"><CheerArt id={c} /></div>
              </div>
            ))}
          </div>

          {result.canCheer && (
            <div className="relative flex flex-col items-center gap-2" data-testid="v2-sibling-cheers">
              <div className="flex gap-4">
                {CHEERS.map((c) => (
                  <button key={c.id} type="button" aria-label={`Send ${c.spoken}`} disabled={busy || !!result.myCheer}
                    onClick={() => void sendCheer(c.id)}
                    className={`h-[72px] w-[72px] rounded-full bg-kp-cream p-3 shadow-md border-b-[6px] border-kp-sand-deep active:translate-y-1 sm:h-20 sm:w-20 ${result.myCheer === c.id ? "ring-4 ring-kp-leaf-deep" : ""} ${result.myCheer && result.myCheer !== c.id ? "opacity-50" : ""}`}
                    data-testid={`v2-sibling-cheer-${c.id}`}>
                    <CheerArt id={c.id} />
                  </button>
                ))}
              </div>
            </div>
          )}

          <KidButton label="Back to the island" tone="go" size="huge" onClick={onClose} className="relative" data-testid="v2-sibling-done">
            <ArrowRight size={54} strokeWidth={3.2} aria-hidden />
          </KidButton>
        </div>
      )}
    </div>
  );
}
