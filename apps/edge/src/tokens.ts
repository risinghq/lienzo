// The colours of the canvas (packages/lienzo/shell/src/style.css), which these
// pages open. They follow the system's scheme, as it does.
export const color = {
  canvas: "light-dark(oklch(95.5% 0.008 85), oklch(17% 0.006 70))",
  surface: "light-dark(oklch(99.2% 0.003 85), oklch(22% 0.006 70))",
  inkStrong: "light-dark(oklch(20% 0.012 70), oklch(97% 0.005 85))",
  ink: "light-dark(oklch(28% 0.012 70), oklch(90% 0.006 85))",
  inkMuted: "light-dark(oklch(47% 0.014 70), oklch(71% 0.012 80))",
  line: "light-dark(oklch(25% 0.015 70 / 12%), oklch(96% 0.01 85 / 11%))",
  lineStrong: "light-dark(oklch(25% 0.015 70 / 22%), oklch(96% 0.01 85 / 20%))",
  accent: "light-dark(oklch(50% 0.2 258), oklch(75% 0.13 258))",
  accentInk: "light-dark(oklch(100% 0 0), oklch(17% 0.006 70))",
} as const;

// Files of the site (apps/site/public), whose names are not hashed.
export const MARK = "/assets/icon.svg";
export const FONT_FACE = `@font-face {
  font-family: "Geist";
  font-weight: 100 900;
  font-display: swap;
  src: url("/assets/geist.woff2") format("woff2");
}`;
