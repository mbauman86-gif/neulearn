/**
 * KidButton: the one chunky button on kid screens. A thick bottom edge presses down on
 * tap. Icon first; the label is for the grown up and the screen reader.
 */
import type { ButtonHTMLAttributes, ReactNode } from "react";

const TONES = {
  cream: "bg-kp-cream text-kp-ink border-kp-sand-deep",
  sun: "bg-kp-sun text-kp-ink border-kp-sun-deep",
  coral: "bg-kp-coral text-kp-ink border-kp-coral-deep",
  leaf: "bg-kp-leaf text-kp-ink border-kp-leaf-mid",
  ocean: "bg-kp-ocean text-kp-ink border-kp-ocean-mid",
  berry: "bg-kp-berry text-kp-ink border-kp-berry-deep",
  // The two deep colors are the only ones that carry white.
  go: "bg-kp-leaf-deep text-white border-kp-ink/40",
  speaker: "bg-kp-ocean-deep text-white border-kp-ink/40",
} as const;

export type KidTone = keyof typeof TONES;

const SIZES = {
  small: "w-12 h-12 border-b-4",
  medium: "w-16 h-16 border-b-[6px]",
  large: "w-[72px] h-[72px] border-b-[6px]",
  huge: "w-24 h-24 border-b-[7px]",
} as const;

export interface KidButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly label: string;
  readonly tone?: KidTone;
  readonly size?: keyof typeof SIZES;
  readonly children: ReactNode;
}

export function KidButton({ label, tone = "cream", size = "medium", className = "", children, ...rest }: KidButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`shrink-0 rounded-full flex items-center justify-center font-kp font-extrabold shadow-md transition-transform active:translate-y-1 active:border-b-2 disabled:opacity-60 ${SIZES[size]} ${TONES[tone]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
