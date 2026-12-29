/**
 * AriIntervention — soft overlay that surfaces an intervention recommendation as a
 * brief Ari moment, spoken aloud.
 *
 * Each action has its own warm phrasing — never shaming, always inviting. The kid sees
 * Ari, hears a short line, taps the big arrow and the lesson resumes (or pauses, for the
 * take_a_break case).
 */
import { useEffect } from "react";
import { ArrowRight, Moon } from "lucide-react";
import { INTERVENTIONS } from "@/lib/childCopy";
import { useNarration } from "@/lib/useNarration";
import { KidPanel } from "../World/KidPanel";
import { KidButton } from "./KidButton";
import type { AriMood } from "./AriCub";

export type InterventionActionTag = keyof typeof INTERVENTIONS;

const MOODS: Record<InterventionActionTag, AriMood> = {
  continue: "cheer",
  encourage: "cheer",
  simplify: "think",
  branch_to_prereq: "think",
  swap_modality: "think",
  model_with_ari: "wave",
  take_a_break: "hug",
};

export interface AriInterventionProps {
  readonly action: InterventionActionTag;
  readonly onDismiss: () => void;
}

export function AriIntervention({ action, onDismiss }: AriInterventionProps) {
  const { speak, isTalking } = useNarration();
  const line = INTERVENTIONS[action];
  useEffect(() => speak(line), [line, speak]);

  return (
    <KidPanel label="Ari" testId={`v2-intervention-${action}`} mood={isTalking && MOODS[action] === "wave" ? "talk" : MOODS[action]}>
      <p className="font-kp text-[26px] font-extrabold leading-tight text-kp-ink">{line}</p>
      <KidButton
        label={action === "take_a_break" ? "Rest" : "Okay"}
        tone={action === "take_a_break" ? "berry" : "go"}
        size="huge"
        onClick={onDismiss}
        data-testid="v2-intervention-dismiss"
      >
        {action === "take_a_break" ? <Moon size={48} strokeWidth={2.6} aria-hidden /> : <ArrowRight size={54} strokeWidth={3.2} aria-hidden />}
      </KidButton>
    </KidPanel>
  );
}
