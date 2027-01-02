/**
 * ChallengeRound: beat your own best, five short questions. The child always chooses to
 * play and can leave at any time. No clock, no other children, and playing always earns
 * something. Only the first answer to each question counts, and the server scores it.
 */
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Volume2, X } from "lucide-react";
import { optionAnswerMatches, questionOptions } from "@shared/answerMatch";
import type { Countables } from "@shared/countables";
import type { NewTreasure } from "@shared/treasures";
import type { PlayEffects } from "@shared/play";
import { apiRequest } from "@/lib/queryClient";
import { useNarration } from "@/lib/useNarration";
import { playSound } from "@/lib/playSounds";
import {
  CHALLENGE_ASK, CHALLENGE_BEAT, CHALLENGE_FAILED, CHALLENGE_FIRST_ASK, CHALLENGE_NEXT, CHALLENGE_PERFECT,
  CHALLENGE_PLAYED, CHALLENGE_STAR, treasureLine,
} from "@/lib/childCopy";
import { AnswerTiles } from "../primitives/AnswerTiles";
import { AriCub } from "../primitives/AriCub";
import { CelebrationShow } from "../primitives/Celebration";
import { CountingObjects } from "../primitives/CountingObjects";
import { KidButton } from "../primitives/KidButton";
import { StarRow } from "../primitives/StarRow";
import { FlagArt, TreasureArt } from "../art/TreasureArt";
import { answerPictureMode } from "../art/Pictures";
import { KidPanel } from "./KidPanel";
import { SeaBackdrop } from "./Seascape";

interface Round {
  readonly id: string;
  readonly questions: ReadonlyArray<{
    questionId: string; prompt: string; type: string; options: string[]; correctAnswer: string | number;
    countables?: Countables;
  }>;
  readonly best: number;
  readonly total: number;
}

interface Outcome {
  readonly score: number;
  readonly total: number;
  readonly previousBest: number;
  readonly best: number;
  readonly result: "beat" | "matched-perfect" | "played";
  readonly treasures: ReadonlyArray<NewTreasure>;
}

export interface ChallengeRoundProps {
  readonly childId: string;
  /** "offer" when Ari brought it up, "flag" when the child tapped the flag. */
  readonly source: "flag" | "offer";
  readonly best: number;
  readonly reveal: PlayEffects["treasureReveal"];
  /** The viewing child's own reading stage. Picture-first answers for a pre-reader. */
  readonly preReader?: boolean;
  /** The child said "not now" before starting. */
  readonly onDecline: () => void;
  readonly onClose: () => void;
}

const RESULT_LINES = { beat: CHALLENGE_BEAT, "matched-perfect": CHALLENGE_PERFECT, played: CHALLENGE_PLAYED } as const;

export function ChallengeRound({ childId, source, best, reveal, preReader = false, onDecline, onClose }: ChallengeRoundProps) {
  const { speak, speakSequence, stop, isTalking } = useNarration();
  const [round, setRound] = useState<Round | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<{ answer: string; right: boolean } | null>(null);
  const [stars, setStars] = useState(0);
  const [failed, setFailed] = useState(false);
  const [starting, setStarting] = useState(false);
  const answers = useRef<Array<{ questionId: string; answer: string }>>([]);
  const timer = useRef<number>();
  const ask = best > 0 ? CHALLENGE_ASK : CHALLENGE_FIRST_ASK;

  useEffect(() => {
    speak(ask);
    return () => window.clearTimeout(timer.current);
  }, [ask, speak]);

  const question = round?.questions[index];
  useEffect(() => {
    if (question) speak(question.prompt);
  }, [question, speak]);

  const fail = () => {
    setFailed(true);
    speak(CHALLENGE_FAILED);
  };

  const start = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const res = await apiRequest("POST", `/api/world/${childId}/challenge`, { source });
      setRound(await res.json());
    } catch {
      fail();
    }
  };

  const finish = async (roundId: string) => {
    const send = async () => (await apiRequest("POST", `/api/world/${childId}/challenge/${roundId}/finish`, { answers: answers.current })).json();
    try {
      // Sending twice is safe: the server keeps the first result.
      const done: Outcome = await send().catch(send);
      setOutcome(done);
      playSound.finish();
      void speakSequence([RESULT_LINES[done.result], ...done.treasures.map((t) => treasureLine(t.name, t.isSparkle))]);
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
      if (isLast) {
        void finish(round.id);
      } else {
        setPicked(null);
        setIndex((i) => i + 1);
      }
    }, 1900);
  };

  if (failed) {
    return (
      <KidPanel label="Star game" testId="v2-challenge-failed">
        <p className="font-kp font-extrabold text-[26px] text-kp-ink">{CHALLENGE_FAILED}</p>
        <KidButton label="Back to the island" tone="go" size="huge" onClick={onClose}>
          <ArrowRight size={52} strokeWidth={3.2} aria-hidden />
        </KidButton>
      </KidPanel>
    );
  }

  if (!round) {
    return (
      <KidPanel label="Star game" testId="v2-challenge-ask" mood={isTalking ? "talk" : "wave"}>
        <div className="flex items-end gap-3">
          <div className="h-24 w-20 shrink-0"><FlagArt /></div>
          <p className="max-w-[270px] text-left font-kp font-extrabold text-[24px] leading-tight text-kp-ink">{ask}</p>
        </div>
        <div className="flex items-center gap-10">
          <KidButton label="Not now" size="huge" onClick={onDecline} data-testid="v2-challenge-not-now">
            <X size={50} strokeWidth={3.2} aria-hidden />
          </KidButton>
          <KidButton label="Yes, play" tone="go" size="huge" disabled={starting} onClick={() => void start()} data-testid="v2-challenge-start">
            <Check size={56} strokeWidth={3.6} aria-hidden />
          </KidButton>
        </div>
      </KidPanel>
    );
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-kp-sky" role="dialog" aria-modal="true" aria-label="Star game" data-testid="v2-challenge-round">
      <div className="fixed inset-0"><SeaBackdrop calm /></div>
      {outcome ? (
        <div className="relative min-h-[100dvh] flex flex-col items-center justify-center gap-4 px-4 py-6 text-center" data-testid="v2-challenge-result" data-result={outcome.result}>
          <CelebrationShow kind={outcome.result === "played" ? "petals" : "lanterns"} edges />
          <StarRow filled={outcome.score} total={outcome.total} best={outcome.best} />
          <p className="relative max-w-xl rounded-[36px] bg-kp-cream px-8 py-3 font-kp font-extrabold text-[28px] sm:text-[36px] leading-tight text-kp-ink shadow-md">
            {RESULT_LINES[outcome.result]}
          </p>
          <div className="relative flex items-end justify-center gap-4">
            <AriCub mood="cheer" className="w-36 h-36 sm:w-56 sm:h-56" />
            {outcome.treasures.map((t, i) => (
              <div
                key={`${t.id}-${i}`}
                className={`rounded-full bg-kp-sun-light p-5 ${reveal === "big" ? "w-44 h-44 sm:w-60 sm:h-60" : "w-36 h-36 sm:w-48 sm:h-48"} ${reveal === "soft" ? "animate-kp-fade" : "animate-kp-pop"}`}
                data-testid={`v2-new-treasure-${t.id}`}
              >
                <TreasureArt id={t.id} sparkles={t.isSparkle ? 3 : 0} />
              </div>
            ))}
          </div>
          <KidButton label="Back to the island" tone="go" size="huge" onClick={onClose} className="relative" data-testid="v2-challenge-done">
            <ArrowRight size={54} strokeWidth={3.2} aria-hidden />
          </KidButton>
        </div>
      ) : (
        <div className="relative min-h-[100dvh] flex flex-col items-center gap-5 px-4 py-4">
          <div className="flex w-full max-w-5xl flex-col-reverse items-center justify-between sm:flex-row sm:items-end sm:gap-2">
            <AriCub mood={picked?.right ? "cheer" : isTalking ? "talk" : "idle"} className="hidden sm:block w-28 h-28" />
            <StarRow filled={stars} total={round.total} best={round.best} />
            <KidButton label="Stop playing" onClick={onClose} className="self-end sm:self-start" data-testid="v2-challenge-leave">
              <X size={32} strokeWidth={3} aria-hidden />
            </KidButton>
          </div>
          {question && (
            <div className="flex flex-1 w-full flex-col items-center justify-center gap-6 pb-6" data-testid="v2-challenge-question" data-index={index}>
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
    </div>
  );
}
