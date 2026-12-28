/**
 * TodayCub — Cub register (K-2) Today screen.
 *
 * Daily queue with up to four sections: Core Learning, Spiral Review, Apply,
 * Devotional. Hero greeting up top, Faith Lens accessible from chrome,
 * three-currency strip, persistent "I'm stuck" / "Take a break" / swap-budget
 * affordances at bottom.
 *
 * Presentational only — accepts a typed queue and child profile via props.
 * Parent route owns the data fetch + handlers.
 */
import type { ReactNode } from "react";
import {
  PencilLine,
  Hash,
  TreeDeciduous,
  Sparkles,
  Music,
  Brush,
  Plus,
  Compass,
  Rocket,
  type LucideIcon,
} from "lucide-react";
import { CurrencyStrip } from "../primitives/CurrencyStrip";
import {
  FaithLensButton,
  type FaithLensContent,
  type FaithMode,
} from "../primitives/FaithLensButton";
import { StuckButton } from "../primitives/StuckButton";
import { BreakButton } from "../primitives/BreakButton";
import { AriCub } from "../primitives/AriCub";
import { QueueCard, type QueueSection } from "../primitives/QueueCard";
import { useNarration } from "@/lib/useNarration";
import { greetingForTimeOfDay } from "@/lib/childCopy";

export interface TodayQueueItem {
  readonly id: string;
  readonly section: QueueSection;
  readonly title: string;
  readonly subtitle: string;
  readonly minutes: number;
  readonly icon: LucideIcon;
  /** Subject tag (MATH/READING/CHARACTER/SCIENCE/DEVOTIONAL), if known — picks
   * the illustrated card badge. Falls back to a section-based badge when absent. */
  readonly subject?: string;
  readonly hasAudio?: boolean;
}

export interface LaterShelfItem {
  readonly id: string;
  readonly title: string;
  readonly icon: LucideIcon;
}

export interface TodayCubProps {
  readonly childName: string;
  readonly currencies: { depth: number; explore: number; comeback: number };
  readonly queue: ReadonlyArray<TodayQueueItem>;
  readonly laterShelf?: ReadonlyArray<LaterShelfItem>;
  /** How many subject swaps the kid has remaining today (default 3). */
  readonly swapsRemaining: number;
  readonly faithLens: FaithLensContent;
  readonly faithMode: FaithMode;
  readonly onQueueItemClick: (id: string) => void;
  readonly onSaveForLater: (id: string) => void;
  readonly onLaterItemClick?: (id: string) => void;
  readonly onSaveNew?: () => void;
  readonly onStuck: () => void;
  readonly onBreak: () => void;
  /** Queue item id currently starting a lesson, if any. Disables that card and
   * shows a spinner so the child can't double-tap while it's loading. */
  readonly openingItemId?: string | null;
  /**
   * Optional override rendered in place of the queue + Later shelf when the queue
   * is empty (everything done for the day, or the parent hasn't generated one yet).
   * Lets the page show a celebratory closure state inside the same chrome.
   */
  readonly emptyState?: ReactNode;
}

export const DEFAULT_QUEUE_ICONS: Readonly<Record<QueueSection, LucideIcon>> = {
  core: PencilLine,
  review: Hash,
  apply: TreeDeciduous,
  devotional: Sparkles,
  stretch: Rocket,
};

export function TodayCub({
  childName,
  currencies,
  queue,
  laterShelf = [],
  swapsRemaining,
  faithLens,
  faithMode,
  onQueueItemClick,
  onSaveForLater,
  onLaterItemClick,
  onSaveNew,
  onStuck,
  onBreak,
  openingItemId = null,
  emptyState,
}: TodayCubProps) {
  const { speak } = useNarration();
  const greeting = greetingForTimeOfDay(new Date().getHours());
  const isEmpty = queue.length === 0;

  return (
    <div
      className="bg-nl-canvas text-nl-ink font-nl-body min-h-[100dvh] pb-12"
      data-testid="v2-today-cub"
    >
      {/* Top chrome — small Ari + greeting (left), currencies + Faith Lens (right) */}
      <header className="flex justify-between items-center w-full px-4 sm:px-6 pt-4 pb-2 max-w-screen-xl mx-auto sticky top-0 bg-nl-canvas z-40">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full overflow-hidden bg-nl-amber-500/10 border-2 border-nl-amber-500/20 flex items-center justify-center">
            <AriCub className="w-full h-full" />
          </div>
          <h1 className="font-nl-display text-[24px] sm:text-[28px] leading-tight tracking-tight">
            {greeting}, {childName}.
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <CurrencyStrip
            depth={currencies.depth}
            explore={currencies.explore}
            comeback={currencies.comeback}
          />
          <FaithLensButton content={faithLens} mode={faithMode} />
        </div>
      </header>

      {/* Hero — today's path */}
      <main className="px-4 sm:px-6 mt-6 sm:mt-10 max-w-screen-xl mx-auto">
        {!isEmpty && (
          <section className="mb-8 sm:mb-12">
            <h2 className="font-nl-display italic text-[40px] sm:text-[56px] leading-[1.05] text-nl-ink mb-3">
              Today's path
            </h2>
            <p className="font-nl-reading text-[18px] sm:text-[22px] text-nl-ink-secondary leading-relaxed max-w-md">
              {queue.length === 1
                ? "One thing to explore. Take your time."
                : `${queue.length} things to explore. Take your time.`}
            </p>
          </section>
        )}

        {/* Either the queue cards OR (when queue is empty) the parent-supplied
            empty state — typically TodayCompleteState. */}
        {isEmpty && emptyState ? (
          <section className="mt-8">{emptyState}</section>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 mb-8 sm:mb-10">
            {queue.map((item) => (
              <QueueCard
                key={item.id}
                section={item.section}
                title={item.title}
                subtitle={item.subtitle}
                minutes={item.minutes}
                subject={item.subject}
                hasAudio={item.hasAudio ?? true}
                isOpening={item.id === openingItemId}
                onClick={() => onQueueItemClick(item.id)}
                onSaveForLater={() => onSaveForLater(item.id)}
                onPlayAudio={() => speak(`${item.title}. ${item.subtitle}`, "replay")}
              />
            ))}
          </section>
        )}

        {/* Later shelf — saved-for-later items + a "save new" CTA. Hidden in
            the empty/end-state so the celebration moment is uncluttered. */}
        {!isEmpty && (
        <section className="mt-6 sm:mt-8">
          <h4 className="font-nl-display text-[20px] sm:text-[24px] text-nl-ink-secondary mb-5 sm:mb-6">
            Later shelf
          </h4>
          <div className="flex flex-wrap gap-3">
            {laterShelf.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onLaterItemClick?.(item.id)}
                  className="bg-nl-raised border border-nl-ink-secondary/10 px-5 py-3 rounded-full flex items-center gap-2 hover:bg-nl-canvas-dim transition-colors"
                  data-testid={`v2-later-shelf-${item.id}`}
                >
                  <Icon size={18} className="text-nl-ink-secondary" />
                  <span className="font-nl-body font-medium text-nl-ink-secondary">{item.title}</span>
                </button>
              );
            })}
            {onSaveNew && (
              <button
                type="button"
                onClick={onSaveNew}
                className="bg-nl-raised border border-nl-ink-secondary/10 px-5 py-3 rounded-full flex items-center gap-2 hover:bg-nl-canvas-dim transition-colors"
                data-testid="v2-later-shelf-add"
              >
                <Plus size={18} className="text-nl-ink-secondary" />
                <span className="font-nl-body font-medium text-nl-ink-secondary">Save new</span>
              </button>
            )}
          </div>
        </section>
        )}
        {/* Bottom chrome — swaps-left + I'm stuck + Take a break (in-flow so it never overlaps cards) */}
        <div className="mt-10 pt-4 flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center bg-nl-raised shadow-sm border border-black/5 rounded-full px-4 py-2.5 min-h-[48px]">
            <Compass size={18} className="text-nl-slate-500 mr-2" />
            <span className="font-nl-body font-bold text-nl-ink-secondary text-sm tracking-wide uppercase">
              {swapsRemaining} {swapsRemaining === 1 ? "swap" : "swaps"} left
            </span>
          </div>
          <div className="flex gap-3">
            <StuckButton onClick={onStuck} />
            <BreakButton onClick={onBreak} />
          </div>
        </div>
      </main>
    </div>
  );
}

// Re-export icon defaults so demos can pick the same set without importing lucide directly.
export { Music, Brush } from "lucide-react";
