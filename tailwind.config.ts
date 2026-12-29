import type { Config } from "tailwindcss";
import { KP } from "./client/src/lib/kpColors";

export default {
  darkMode: ["class"],
  content: ["./client/index.html", "./client/src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      borderRadius: {
        lg: ".5625rem", /* 9px */
        md: ".375rem", /* 6px */
        sm: ".1875rem", /* 3px */
      },
      colors: {
        // Flat / base colors (regular buttons)
        background: "hsl(var(--background) / <alpha-value>)",
        foreground: "hsl(var(--foreground) / <alpha-value>)",
        border: "hsl(var(--border) / <alpha-value>)",
        input: "hsl(var(--input) / <alpha-value>)",
        card: {
          DEFAULT: "hsl(var(--card) / <alpha-value>)",
          foreground: "hsl(var(--card-foreground) / <alpha-value>)",
          border: "hsl(var(--card-border) / <alpha-value>)",
        },
        popover: {
          DEFAULT: "hsl(var(--popover) / <alpha-value>)",
          foreground: "hsl(var(--popover-foreground) / <alpha-value>)",
          border: "hsl(var(--popover-border) / <alpha-value>)",
        },
        primary: {
          DEFAULT: "hsl(var(--primary) / <alpha-value>)",
          foreground: "hsl(var(--primary-foreground) / <alpha-value>)",
          border: "var(--primary-border)",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary) / <alpha-value>)",
          foreground: "hsl(var(--secondary-foreground) / <alpha-value>)",
          border: "var(--secondary-border)",
        },
        muted: {
          DEFAULT: "hsl(var(--muted) / <alpha-value>)",
          foreground: "hsl(var(--muted-foreground) / <alpha-value>)",
          border: "var(--muted-border)",
        },
        accent: {
          DEFAULT: "hsl(var(--accent) / <alpha-value>)",
          foreground: "hsl(var(--accent-foreground) / <alpha-value>)",
          border: "var(--accent-border)",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive) / <alpha-value>)",
          foreground: "hsl(var(--destructive-foreground) / <alpha-value>)",
          border: "var(--destructive-border)",
        },
        ring: "hsl(var(--ring) / <alpha-value>)",
        chart: {
          "1": "hsl(var(--chart-1) / <alpha-value>)",
          "2": "hsl(var(--chart-2) / <alpha-value>)",
          "3": "hsl(var(--chart-3) / <alpha-value>)",
          "4": "hsl(var(--chart-4) / <alpha-value>)",
          "5": "hsl(var(--chart-5) / <alpha-value>)",
        },
        sidebar: {
          ring: "hsl(var(--sidebar-ring) / <alpha-value>)",
          DEFAULT: "hsl(var(--sidebar) / <alpha-value>)",
          foreground: "hsl(var(--sidebar-foreground) / <alpha-value>)",
          border: "hsl(var(--sidebar-border) / <alpha-value>)",
        },
        "sidebar-primary": {
          DEFAULT: "hsl(var(--sidebar-primary) / <alpha-value>)",
          foreground: "hsl(var(--sidebar-primary-foreground) / <alpha-value>)",
          border: "var(--sidebar-primary-border)",
        },
        "sidebar-accent": {
          DEFAULT: "hsl(var(--sidebar-accent) / <alpha-value>)",
          foreground: "hsl(var(--sidebar-accent-foreground) / <alpha-value>)",
          border: "var(--sidebar-accent-border)"
        },
        status: {
          online: "rgb(34 197 94)",
          away: "rgb(245 158 11)",
          busy: "rgb(239 68 68)",
          offline: "rgb(156 163 175)",
        },

        // Neulearn v2 design tokens. See .stitch/DESIGN.md for the full spec.
        // Namespaced "nl-*" so they don't collide with shadcn-ui colors.
        "nl-canvas": "#F5EFE2",
        "nl-canvas-dim": "#EBE3D2",
        "nl-raised": "#FBF7EC",
        "nl-dyslexia": "#FAF1D9",
        "nl-ink": "#2A2520",
        "nl-ink-secondary": "#5C5346",
        "nl-ink-tertiary": "#8C8273",
        "nl-amber": {
          50: "#FBF1DC",
          200: "#F2CF82",
          500: "#C8923A",
          700: "#8E6526",
        },
        "nl-moss": {
          50: "#E9EFE0",
          200: "#B5C99B",
          500: "#6F8A52",
          700: "#4D6238",
        },
        "nl-slate": {
          50: "#E2E7EC",
          200: "#9FB1C0",
          500: "#496478",
          700: "#2F4253",
        },
        // Reserved Faith Lens color — appears NOWHERE else in the system.
        "nl-faith": "#D6A85B",
        "nl-error": "#A14A3A",

        // Kid play tokens (login, island, lesson, challenge). See the note at the top of
        // .stitch/DESIGN.md. Older screens keep nl-*.
        ...Object.fromEntries(Object.entries(KP).map(([name, hex]) => [`kp-${name}`, hex])),
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        heading: ["var(--font-heading)"],
        label: ["var(--font-label)"],
        serif: ["var(--font-serif)"],
        mono: ["var(--font-mono)"],
        child: ["var(--font-child)"],
        // Neulearn v2 typography (.stitch/DESIGN.md §3)
        "nl-display": ["Newsreader", "Georgia", "serif"],
        "nl-body": ["Inter", "system-ui", "sans-serif"],
        "nl-reading": ["'Atkinson Hyperlegible'", "Inter", "system-ui", "sans-serif"],
        // Kid play: Nunito for labels, Atkinson for what is being learned.
        kp: ["Nunito", "Quicksand", "system-ui", "sans-serif"],
        "kp-learn": ["'Atkinson Hyperlegible'", "Nunito", "system-ui", "sans-serif"],
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "kp-bob": { "0%, 100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-6px)" } },
        "kp-sway": { "0%, 100%": { transform: "rotate(-2deg)" }, "50%": { transform: "rotate(2deg)" } },
        "kp-drift": { "0%, 100%": { transform: "translateX(0)" }, "50%": { transform: "translateX(18px)" } },
        "kp-wave": { "0%, 100%": { transform: "rotate(-8deg)" }, "50%": { transform: "rotate(14deg)" } },
        "kp-talk": { "0%, 100%": { transform: "scaleY(1)" }, "50%": { transform: "scaleY(0.45)" } },
        "kp-breathe": { "0%, 100%": { transform: "scale(1)" }, "50%": { transform: "scale(1.03)" } },
        "kp-glow": { "0%, 100%": { opacity: "0.45", transform: "scale(1)" }, "50%": { opacity: "0.9", transform: "scale(1.08)" } },
        "kp-pop": { "0%": { transform: "scale(0)" }, "65%": { transform: "scale(1.18)" }, "100%": { transform: "scale(1)" } },
        "kp-grow": { "0%": { transform: "scaleY(0.3)" }, "60%": { transform: "scaleY(1.12)" }, "100%": { transform: "scaleY(1)" } },
        "kp-bounce": { "0%, 100%": { transform: "translateY(0)" }, "35%": { transform: "translateY(-16px)" }, "70%": { transform: "translateY(-5px)" } },
        "kp-wiggle": { "0%, 100%": { transform: "translateX(0)" }, "20%, 60%": { transform: "translateX(-9px)" }, "40%, 80%": { transform: "translateX(9px)" } },
        "kp-fade": { from: { opacity: "0" }, to: { opacity: "1" } },
        "kp-fly": { "0%": { transform: "translate(var(--kp-fx, 0), var(--kp-fy, 0)) rotate(0deg)" }, "100%": { transform: "translate(0, 0) rotate(0deg)" } },
        "kp-fall": { "0%": { transform: "translateY(-100vh) rotate(-260deg)" }, "100%": { transform: "translateY(0) rotate(0deg)" } },
        "kp-rise": { "0%": { transform: "translateY(90vh)" }, "100%": { transform: "translateY(0)" } },
        "kp-flutter": { "0%": { transform: "translate(-30vw, 60vh)" }, "35%": { transform: "translate(9vw, 22vh)" }, "70%": { transform: "translate(-8vw, 8vh)" }, "100%": { transform: "translate(0, 0)" } },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "kp-bob": "kp-bob 2.6s ease-in-out infinite",
        "kp-sway": "kp-sway 4s ease-in-out infinite",
        "kp-drift": "kp-drift 14s ease-in-out infinite",
        "kp-wave": "kp-wave 1.1s ease-in-out infinite",
        "kp-talk": "kp-talk 0.32s ease-in-out infinite",
        "kp-breathe": "kp-breathe 3.4s ease-in-out infinite",
        "kp-glow": "kp-glow 1.8s ease-in-out infinite",
        "kp-pop": "kp-pop 0.45s ease-out both",
        "kp-grow": "kp-grow 0.9s ease-out both",
        "kp-bounce": "kp-bounce 0.7s ease-out",
        "kp-wiggle": "kp-wiggle 0.45s ease-in-out",
        "kp-fade": "kp-fade 0.35s ease-out both",
        "kp-fly": "kp-fly 2.6s ease-in-out both",
        "kp-fall": "kp-fall 2.8s ease-out both",
        "kp-rise": "kp-rise 3s ease-out both",
        "kp-flutter": "kp-flutter 2.9s ease-out both",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;
