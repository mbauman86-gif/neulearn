/**
 * IslandHome: the island plus its few controls. Ari and what he is saying at the top,
 * then Help, the treasure chest, the challenge flag and Rest along the beach.
 *
 * Presentational. TodayPage (and the preview page) own data and handlers.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Hand, Moon, Music } from "lucide-react";
import type { PlayEffects } from "@shared/play";
import type { NewTreasure } from "@shared/treasures";
import { AriCub } from "../primitives/AriCub";
import { FaithLensButton, type FaithLensContent } from "../primitives/FaithLensButton";
import { KidButton } from "../primitives/KidButton";
import { ChestArt, FlagArt, TreasureArt } from "../art/TreasureArt";
import { SiblingArt } from "../art/SiblingArt";
import { KP } from "@/lib/kpColors";
import { IslandScene, type IslandSceneProps } from "./IslandScene";
import { PhoneIslandScene } from "./PhoneIslandScene";

/** What Help is pointing at while Ari explains it. */
export type HelpTarget = "signs" | "gates" | "chest" | "flag" | null;

export interface IslandHomeProps {
  readonly scene: IslandSceneProps;
  /** What Ari says now. Shown for the grown up; always spoken too. */
  readonly line: string;
  readonly isTalking: boolean;
  readonly effectsMuted: boolean;
  readonly flag: PlayEffects["flag"];
  readonly peek: NewTreasure | null;
  readonly helpTarget: HelpTarget;
  /** Null hides the lens (Values Only). */
  readonly faithLens: FaithLensContent | null;
  readonly onOpenLens?: () => void;
  readonly onHearAgain: () => void;
  readonly onToggleEffects: () => void;
  readonly onHelp: () => void;
  readonly onRest: () => void;
  readonly onChest: () => void;
  readonly onFlag: () => void;
  /** Sibling challenge button. Hidden when not given or "hidden". */
  readonly siblingLook?: PlayEffects["flag"];
  readonly siblingBadge?: boolean;
  readonly onSibling?: () => void;
  /** Round 8: grade 5 and up get a small explorer detail near the top. Same island. */
  readonly olderKid?: boolean;
  readonly children?: ReactNode;
}

const FLAG_SIZE: Record<PlayEffects["flag"], string> = {
  hidden: "",
  quiet: "w-16 h-16 opacity-80",
  normal: "w-[84px] h-[84px]",
  glowing: "w-[88px] h-[88px]",
  "big-glowing": "w-[104px] h-[104px]",
};

const Glow = ({ show }: { show: boolean }) =>
  show ? <span className="absolute -inset-2 rounded-full bg-kp-sun-light animate-kp-glow" aria-hidden /> : null;

/** Round 8: a small explorer detail (a compass) for the light grown-up touch. Decorative. */
function CompassBadge() {
  return (
    <span
      className="shrink-0 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-kp-cream/70 border-2 border-dashed border-kp-sand-deep flex items-center justify-center"
      aria-hidden
      data-testid="v2-explorer-detail"
    >
      <svg viewBox="0 0 100 100" className="w-8 h-8 sm:w-9 sm:h-9">
        <circle cx="50" cy="50" r="44" fill={KP.cream} stroke={KP.ink} strokeWidth="6" />
        <path d="M50 20 L60 50 L50 80 L40 50Z" fill={KP.coral} />
        <path d="M20 50 L50 42 L80 50 L50 58Z" fill={KP.ocean} />
        <circle cx="50" cy="50" r="6" fill={KP.ink} />
      </svg>
    </span>
  );
}

// The island sits only between the header and the bottom toolbar.
// ParentPreviewFrame already keeps this whole screen below the parent bar.
const HEADER_RESERVE = 100;
const FOOTER_RESERVE = 132;

export function IslandHome(props: IslandHomeProps) {
  const { scene, line, isTalking, effectsMuted, flag, peek, helpTarget, faithLens } = props;
  const glowing = flag === "glowing" || flag === "big-glowing";
  const rootRef = useRef<HTMLDivElement>(null);
  const [phone, setPhone] = useState(() => window.innerWidth < 600);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setPhone(el.clientWidth < 600);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={rootRef} className="kp-root fixed inset-0 overflow-hidden max-[599px]:bg-kp-sand font-kp text-kp-ink" data-testid="v2-today-cub">
      {phone
        ? <PhoneIslandScene {...scene} insetTop={HEADER_RESERVE} insetBottom={FOOTER_RESERVE} onDesktopWidth={() => setPhone(false)} />
        : <IslandScene {...scene} insetTop={HEADER_RESERVE} insetBottom={FOOTER_RESERVE} />}

      <header className="absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3 sm:px-4 max-sm:bg-kp-sky max-sm:rounded-b-[28px] max-sm:shadow-md pointer-events-none">
        <div className="flex min-w-0 items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={props.onHearAgain}
            aria-label="Hear Ari again"
            className="shrink-0 w-[72px] h-[72px] rounded-full bg-kp-cream border-b-[6px] border-kp-sun-deep p-1 shadow-md transition-transform active:translate-y-1"
            data-testid="v2-ari-speak"
          >
            <AriCub headOnly mood={isTalking ? "talk" : "idle"} className="w-full h-full" />
          </button>
          <p
            className="hidden sm:block max-w-[300px] rounded-[24px] rounded-bl-md bg-kp-cream px-4 py-2 text-[20px] font-extrabold leading-tight shadow-md"
            data-testid="v2-ari-line"
          >
            {line}
          </p>
        </div>
        <div className="flex items-center gap-3 pointer-events-auto">
          {props.olderKid && <span className={props.siblingLook && props.siblingLook !== "hidden" && props.onSibling ? "max-[599px]:hidden" : "contents"}><CompassBadge /></span>}
          {faithLens && <FaithLensButton content={faithLens} mode="subtle" size="kid" onOpen={props.onOpenLens} />}
          <KidButton
            label={effectsMuted ? "Turn sounds on" : "Make sounds quiet"}
            aria-pressed={effectsMuted}
            onClick={props.onToggleEffects}
            data-testid="v2-effects-toggle"
          >
            <span className="relative flex" aria-hidden>
              <Music size={32} strokeWidth={2.6} className={effectsMuted ? "opacity-50" : ""} />
              {effectsMuted && <span className="absolute left-1/2 top-1/2 h-[3px] w-10 -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded-full bg-kp-ink" />}
            </span>
          </KidButton>
        </div>
      </header>

      {/* Round 8: its own spot, left side above Help, so it never crowds the chest,
          the challenge flag, Help or Rest (it used to sit right next to the flag). */}
      {props.siblingLook && props.siblingLook !== "hidden" && props.onSibling && (
        <button
          type="button"
          onClick={props.onSibling}
          aria-label="Play with your brother or sister"
          className={`island-sibling absolute left-3 sm:left-[124px] bottom-32 sm:bottom-3 z-30 transition-transform active:translate-y-1 ${FLAG_SIZE[props.siblingLook]}`}
          data-testid="v2-sibling-button"
          data-look={props.siblingLook}
        >
          <Glow show={props.siblingLook === "glowing" || props.siblingLook === "big-glowing"} />
          <SiblingArt className="relative w-full h-full" />
          {props.siblingBadge && (
            <span className="absolute -right-1 -top-1 h-6 w-6 rounded-full bg-kp-coral border-[3px] border-white animate-kp-bounce" aria-hidden data-testid="v2-sibling-badge" />
          )}
        </button>
      )}

      <footer className="absolute inset-x-0 bottom-0 z-20 flex items-end justify-between p-3 sm:px-4 max-sm:bg-kp-sand max-sm:rounded-t-[28px] max-sm:shadow-[0_-4px_12px_rgba(43,33,64,0.18)] pointer-events-none" data-testid="v2-island-toolbar">
        <KidButton label="Help" tone="sun" size="large" onClick={props.onHelp} className="pointer-events-auto" data-testid="v2-stuck-button">
          <Hand size={36} strokeWidth={2.4} aria-hidden />
        </KidButton>
        <div className="flex items-end gap-4 sm:gap-10 pointer-events-auto">
          <button
            type="button"
            onClick={props.onChest}
            aria-label="My treasures"
            className="relative w-[84px] h-[80px] sm:w-[104px] sm:h-[94px] transition-transform active:translate-y-1"
            data-testid="v2-treasure-chest-button"
          >
            <Glow show={helpTarget === "chest"} />
            <ChestArt className="relative w-full h-full" />
            {peek && (
              <span
                className="absolute -top-14 -left-9 w-16 h-16 rounded-full bg-kp-cream p-2.5 shadow-md animate-kp-bob"
                aria-hidden
                data-testid="v2-treasure-peek"
              >
                <TreasureArt id={peek.id} />
              </span>
            )}
          </button>
          {flag !== "hidden" && (
            <button
              type="button"
              onClick={props.onFlag}
              aria-label="Star game: beat your best"
              className={`relative transition-transform active:translate-y-1 ${FLAG_SIZE[flag]}`}
              data-testid="v2-challenge-flag"
              data-flag={flag}
            >
              <Glow show={glowing || helpTarget === "flag"} />
              <FlagArt className="relative w-full h-full" />
            </button>
          )}
        </div>
        <KidButton label="Rest" tone="berry" size="large" onClick={props.onRest} className="pointer-events-auto" data-testid="v2-break-button">
          <Moon size={36} strokeWidth={2.4} aria-hidden />
        </KidButton>
      </footer>

      {props.children}
    </div>
  );
}
