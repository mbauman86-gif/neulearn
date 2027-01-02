import { Atom, BookOpen, Compass, FlaskConical, Globe, Leaf, NotebookPen, Triangle } from "lucide-react";
import { olderLessonVisualKind } from "@shared/olderLessonVisual";
import { PLACES, type PlaceSubject } from "@shared/places";

const LABELS: Record<PlaceSubject, string> = {
  MATH: "Math",
  READING: "Reading",
  SCIENCE: "Science",
  CHARACTER: "Character",
};

export function OlderLessonVisual({ subject, skillName }: { subject: PlaceSubject; skillName: string }) {
  const kind = olderLessonVisualKind(subject, skillName);
  const icon = { size: 88, strokeWidth: 1.6, "aria-hidden": true } as const;
  let art;
  switch (kind) {
    case "equation":
      art = (
        <svg viewBox="0 0 160 120" className="h-28 w-32 sm:h-40 sm:w-48" aria-hidden="true">
          <rect x="4" y="12" width="152" height="96" rx="12" fill="#1e293b" stroke="#64748b" strokeWidth="2" />
          <text x="80" y="55" textAnchor="middle" fill="#f8fafc" fontSize="28" fontFamily="ui-monospace, monospace" fontWeight="700">2x + 3</text>
          <path d="M25 70h110" stroke="#475569" strokeWidth="2" />
          <text x="80" y="96" textAnchor="middle" fill="#5eead4" fontSize="26" fontFamily="ui-monospace, monospace" fontWeight="700">= 11</text>
        </svg>
      );
      break;
    case "ratio":
      art = (
        <svg viewBox="0 0 160 120" className="h-28 w-32 sm:h-40 sm:w-48" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={"a" + i} x={8 + i * 29} y="22" width="25" height="30" rx="4" fill={i < 3 ? "#5eead4" : "#334155"} stroke="#94a3b8" />
          ))}
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={"b" + i}>
              <rect x={8 + i * 29} y="66" width="11" height="30" rx="2" fill={i < 3 ? "#93c5fd" : "#334155"} />
              <rect x={21 + i * 29} y="66" width="11" height="30" rx="2" fill={i < 3 ? "#93c5fd" : "#334155"} />
            </g>
          ))}
        </svg>
      );
      break;
    case "graph":
      art = (
        <svg viewBox="0 0 160 120" className="h-28 w-32 sm:h-40 sm:w-48" aria-hidden="true">
          <g stroke="#475569" strokeWidth="1">
            <path d="M20 90h125M20 65h125M20 40h125M20 15h125M45 10v95M75 10v95M105 10v95M135 10v95" />
          </g>
          <path d="M20 8v97h132" fill="none" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M28 96L140 23" stroke="#5eead4" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="52" cy="80" r="5" fill="#5eead4" />
          <circle cx="84" cy="59" r="5" fill="#5eead4" />
          <circle cx="116" cy="39" r="5" fill="#5eead4" />
        </svg>
      );
      break;
    case "geometry": art = <Triangle {...icon} />; break;
    case "writing": art = <NotebookPen {...icon} />; break;
    case "flask": art = <FlaskConical {...icon} />; break;
    case "globe": art = <Globe {...icon} />; break;
    case "atom": art = <Atom {...icon} />; break;
    case "leaf": art = <Leaf {...icon} />; break;
    case "compass": art = <Compass {...icon} />; break;
    case "faith":
      art = (
        <svg viewBox="0 0 120 120" className="h-28 w-28" aria-hidden="true">
          <path d="M60 8v36M48 20h24" fill="none" stroke="#fde68a" strokeWidth="5" strokeLinecap="round" />
          <path d="M60 62C46 51 29 50 13 54v49c17-4 33-2 47 9 14-11 30-13 47-9V54c-16-4-33-3-47 8zM60 62v50" fill="none" stroke="#e2e8f0" strokeWidth="4" strokeLinejoin="round" />
        </svg>
      );
      break;
    default: art = <BookOpen {...icon} />;
  }
  return (
    <div
      className="flex h-48 w-44 shrink-0 flex-col items-center justify-center gap-3 rounded-2xl border border-slate-600 bg-slate-800 p-3 text-teal-200 shadow-lg sm:h-72 sm:w-72"
      data-testid="v2-older-lesson-visual"
      data-visual={kind}
      role="img"
      aria-label={(LABELS[subject] ?? PLACES.READING.subjectWord) + " lesson illustration"}
    >
      {art}
      <span aria-hidden="true" className="text-sm font-bold uppercase tracking-widest text-slate-200">{LABELS[subject]}</span>
    </div>
  );
}
