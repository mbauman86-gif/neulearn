/**
 * QueueCard — a single item in the daily queue (Core Learning, Spiral Review, Apply,
 * or Devotional). Rendered on the Today screen; tap to open the lesson player.
 *
 * Per .stitch/DESIGN.md and .stitch/screens/01_child-home-cub.html:
 *   - Cream-raised surface, generous radius, thin warm border, soft shadow.
 *   - Left-edge color strip identifies the section (amber / moss / slate / faith-gold).
 *   - Read-aloud (karaoke) speaker glyph in the corner indicates the card has audio.
 *   - "Save for later" never shows shame — just a quiet move to the Later shelf.
 */
import { Volume2, Clock, MoveRight, Loader2, type LucideIcon } from "lucide-react";
import { SubjectBadge } from "./SubjectBadge";

export type QueueSection = "core" | "review" | "apply" | "devotional" | "stretch";

const SECTION_STRIPS: Readonly<Record<QueueSection, string>> = {
  core: "bg-nl-amber-500",
  review: "bg-nl-moss-500",
  apply: "bg-nl-slate-500",
  devotional: "bg-nl-faith",
  stretch: "bg-nl-amber-500",
};

const SECTION_TINTS: Readonly<Record<QueueSection, string>> = {
  core: "bg-nl-amber-500/10 text-nl-amber-500",
  review: "bg-nl-moss-500/10 text-nl-moss-500",
  apply: "bg-nl-slate-500/10 text-nl-slate-500",
  devotional: "bg-nl-faith/10 text-nl-faith",
  stretch: "bg-nl-amber-500/10 text-nl-amber-500",
};

const SECTION_LABELS: Readonly<Record<QueueSection, string>> = {
  core: "Core Learning",
  review: "Spiral Review",
  apply: "Apply",
  devotional: "Today's Wonder",
  stretch: "Stretch",
};

export interface QueueCardProps {
  readonly section: QueueSection;
  readonly title: string;
  readonly subtitle: string;
  readonly minutes: number;
  /** Subject tag (MATH/READING/CHARACTER/SCIENCE/DEVOTIONAL) used to pick the
   * illustrated SubjectBadge. Falls back to a section-based pick when absent. */
  readonly subject?: string;
  /** @deprecated unused now that QueueCard renders its own SubjectBadge; kept
   * typed so older callers (preview demos) still compile without edits. */
  readonly icon?: LucideIcon;
  readonly hasAudio?: boolean;
  /** True while a lesson is being created/opened for this card. Disables tapping
   * and shows a spinner so the child can't double-tap and open two lessons. */
  readonly isOpening?: boolean;
  /** Show "Save for later" link. Defaults true. Hidden once already saved. */
  readonly showSaveForLater?: boolean;
  readonly onClick: () => void;
  readonly onSaveForLater?: () => void;
  /** Read the title + subtitle aloud. Tapping this never opens the lesson. */
  readonly onPlayAudio?: () => void;
}

export function QueueCard({
  section,
  title,
  subtitle,
  minutes,
  subject,
  hasAudio = true,
  isOpening = false,
  showSaveForLater = true,
  onClick,
  onSaveForLater,
  onPlayAudio,
}: QueueCardProps) {
  return (
    <article
      className={`relative bg-nl-raised rounded-[2rem] p-6 sm:p-8 shadow-sm border border-black/5 transition-shadow overflow-hidden group ${
        isOpening ? "opacity-70 cursor-wait" : "hover:shadow-md cursor-pointer"
      }`}
      onClick={() => {
        if (!isOpening) onClick();
      }}
      onKeyDown={(e) => {
        if (isOpening) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      role="button"
      tabIndex={0}
      aria-busy={isOpening}
      aria-label={isOpening ? `Opening ${title}` : `${SECTION_LABELS[section]}: ${title}, ${minutes} minutes`}
      data-testid={`v2-queue-card-${section}`}
    >
      {/* Left-edge color strip — semantic section indicator */}
      <div className={`absolute top-0 left-0 w-3 h-full ${SECTION_STRIPS[section]}`} aria-hidden />

      <div className="flex justify-between items-start mb-6">
        <div className={`w-16 h-16 sm:w-[4.5rem] sm:h-[4.5rem] rounded-2xl flex items-center justify-center ${SECTION_TINTS[section]}`}>
          <SubjectBadge subject={subject} section={section} size={48} />
        </div>
        {hasAudio && onPlayAudio ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlayAudio();
            }}
            className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-nl-amber-500 hover:text-nl-amber-500/70 hover:bg-nl-amber-500/10 transition-colors"
            aria-label={`Hear: ${title}`}
            data-testid={`v2-queue-card-${section}-speaker`}
          >
            <Volume2 size={24} />
          </button>
        ) : (
          hasAudio && (
            <Volume2 size={24} className="text-nl-amber-500/50" aria-label="Read-along available" />
          )
        )}
      </div>

      <h3 className="font-nl-reading font-bold text-[26px] sm:text-[28px] text-nl-ink mb-2 leading-tight">
        {title}
      </h3>
      <p className="font-nl-reading text-[18px] sm:text-[20px] text-nl-ink-secondary mb-6 leading-relaxed">
        {subtitle}
      </p>

      <div className="flex items-center justify-between">
        <div className="flex items-center text-nl-ink-secondary font-medium gap-2">
          <Clock size={18} />
          <span className="font-nl-body tracking-wide uppercase text-sm">~{minutes} min</span>
        </div>
        <div className="flex items-center gap-3">
          {showSaveForLater && onSaveForLater && !isOpening && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSaveForLater();
              }}
              className="min-h-[48px] px-2 flex items-center text-[12px] font-nl-body text-nl-ink-tertiary hover:text-nl-ink-secondary underline underline-offset-2 transition-colors"
              data-testid={`v2-queue-card-${section}-save-for-later`}
            >
              Save for later
            </button>
          )}
          {isOpening ? (
            <Loader2 size={20} className="text-nl-amber-500 animate-spin" aria-hidden />
          ) : (
            <MoveRight size={20} className="text-nl-ink-tertiary group-hover:text-nl-amber-500 transition-colors" />
          )}
        </div>
      </div>
    </article>
  );
}
