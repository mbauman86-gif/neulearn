/**
 * The kid play palette (kp-*). One source for the Tailwind tokens and for the SVG art,
 * so no component carries a raw hex value.
 *
 * Bright fills carry kp-ink text or icons. White is only for the two deep colors.
 */
export const KP = {
  ink: "#2B2140",
  cream: "#FFFBF0",
  sky: "#BDE8FF",
  sand: "#FFE3A8",
  sun: "#FFC93C",
  coral: "#FF7A59",
  leaf: "#4CC36B",
  ocean: "#38B6E8",
  berry: "#B78AF0",
  "leaf-deep": "#1E7F46",
  "ocean-deep": "#0B6E99",

  // Shades for the illustrations only.
  white: "#FFFFFF",
  "sky-top": "#8FD6FF",
  "sky-night": "#4B5BA8",
  "sky-dusk": "#8C86D6",
  "sand-deep": "#F2C877",
  "sun-deep": "#F5A81C",
  "sun-light": "#FFE08A",
  "coral-deep": "#E4572F",
  "coral-light": "#FFB39C",
  "leaf-mid": "#36A857",
  "leaf-light": "#8EDD8F",
  grass: "#A5E07E",
  "grass-deep": "#7FCB62",
  "ocean-light": "#7FD6F5",
  "ocean-mid": "#1F9ACB",
  "berry-deep": "#8A5AD0",
  "berry-light": "#DCC6FB",
  bark: "#9B6239",
  "bark-deep": "#7A4826",
  "bark-light": "#C98F5E",
  stone: "#D8D3E2",
  "stone-deep": "#ADA6BF",
  mane: "#E8862A",
  "mane-deep": "#C96A17",
  fur: "#FFD07A",
  "fur-light": "#FFEBC2",
  blush: "#FF9E8F",
  pink: "#FF9EC4",
} as const;

export type KpColor = keyof typeof KP;
