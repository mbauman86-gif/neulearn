/**
 * SubjectBadge — large, warm, illustrated picture badge for a Today card.
 *
 * Pre-readers can't rely on a tiny generic pencil glyph to tell Math apart from
 * Reading. This renders a distinct, colorful inline SVG per subject (falling back
 * to a section-based pick when the queue item has no subject yet) so each card is
 * recognizable by shape and color alone, per ARCHITECTURE.md's picture-led Cub
 * register requirement.
 */
import type { QueueSection } from "./QueueCard";

export type BadgeKind = "MATH" | "READING" | "CHARACTER" | "SCIENCE" | "DEVOTIONAL";

const SECTION_TO_BADGE: Readonly<Record<QueueSection, BadgeKind>> = {
  core: "MATH",
  review: "READING",
  apply: "SCIENCE",
  devotional: "DEVOTIONAL",
  // Stretch items always carry a real subject, so this is only the fallback.
  stretch: "SCIENCE",
};

function badgeKindFor(subject: string | undefined, section: QueueSection): BadgeKind {
  const normalized = subject?.toUpperCase();
  if (
    normalized === "MATH" ||
    normalized === "READING" ||
    normalized === "CHARACTER" ||
    normalized === "SCIENCE" ||
    normalized === "DEVOTIONAL"
  ) {
    return normalized;
  }
  return SECTION_TO_BADGE[section];
}

export interface SubjectBadgeProps {
  readonly subject?: string;
  readonly section: QueueSection;
  readonly size?: number;
}

export function SubjectBadge({ subject, section, size = 64 }: SubjectBadgeProps) {
  const kind = badgeKindFor(subject, section);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-hidden
      data-testid={`v2-subject-badge-${kind.toLowerCase()}`}
    >
      {BADGE_CONTENT[kind]}
    </svg>
  );
}

const BADGE_CONTENT: Readonly<Record<BadgeKind, JSX.Element>> = {
  MATH: (
    <g>
      <rect x="6" y="30" width="20" height="20" rx="5" fill="#F5A623" />
      <rect x="26" y="18" width="20" height="20" rx="5" fill="#F7C04A" />
      <rect x="38" y="36" width="20" height="20" rx="5" fill="#E8871E" />
      <text x="16" y="44" fontSize="15" fontWeight="700" fill="#fff" textAnchor="middle">
        1
      </text>
      <text x="36" y="32" fontSize="15" fontWeight="700" fill="#fff" textAnchor="middle">
        2
      </text>
      <text x="48" y="50" fontSize="15" fontWeight="700" fill="#fff" textAnchor="middle">
        3
      </text>
    </g>
  ),
  READING: (
    <g>
      <path d="M8 14c10-6 20-6 24 0v36c-4-6-14-6-24 0V14z" fill="#4C9F70" />
      <path d="M56 14c-10-6-20-6-24 0v36c4-6 14-6 24 0V14z" fill="#6BBF8C" />
      <path d="M32 14v36" stroke="#2F6B48" strokeWidth="2" />
      <path d="M14 22c4-2 9-2 12 0" stroke="#2F6B48" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M14 30c4-2 9-2 12 0" stroke="#2F6B48" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>
  ),
  CHARACTER: (
    <g>
      <path
        d="M32 54S8 39 8 23a13 13 0 0 1 24-7 13 13 0 0 1 24 7c0 16-24 31-24 31z"
        fill="#E8716B"
      />
      <path d="M48 8l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#F7C04A" />
    </g>
  ),
  SCIENCE: (
    <g>
      <path d="M18 8c9-4 17-3 22 5-10 1-17 8-19 19-9-5-11-16-3-24z" fill="#4C9F70" />
      <circle cx="26" cy="38" r="14" fill="none" stroke="#3B6FA0" strokeWidth="5" />
      <line x1="36" y1="48" x2="54" y2="56" stroke="#3B6FA0" strokeWidth="6" strokeLinecap="round" />
    </g>
  ),
  DEVOTIONAL: (
    <g>
      <path d="M20 32h24l-5 24H25z" fill="#E8C168" />
      <rect x="16" y="24" width="32" height="10" rx="5" fill="#D9A441" />
      <circle cx="32" cy="14" r="7" fill="#F7E08A" />
      <path d="M32 2l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5L25.5 8.5 30 6.5z" fill="#F7E08A" />
    </g>
  ),
};
