// The colours of the canvas (packages/lienzo/shell/src/style.css), which these
// pages open. They follow the system's scheme, as it does.
export const color = {
  canvas: "light-dark(oklch(94.5% 0.004 85), oklch(22.5% 0.003 70))",
  surface: "light-dark(oklch(100% 0 0), oklch(27.5% 0.003 70))",
  raised: "light-dark(oklch(96.3% 0.003 85), oklch(33.5% 0.003 70))",
  inkStrong: "light-dark(oklch(22% 0.005 70), oklch(94% 0.003 85))",
  ink: "light-dark(oklch(30% 0.005 70), oklch(89% 0.003 85))",
  inkMuted: "light-dark(oklch(50% 0.006 70), oklch(74% 0.005 80))",
  line: "light-dark(oklch(25% 0.005 70 / 10%), oklch(96% 0.005 85 / 10%))",
  lineStrong: "light-dark(oklch(25% 0.005 70 / 22%), oklch(96% 0.005 85 / 20%))",
  accent: "light-dark(oklch(50% 0.2 258), oklch(75% 0.13 258))",
  accentInk: "light-dark(oklch(100% 0 0), oklch(22.5% 0.003 70))",
  danger: "light-dark(oklch(52% 0.19 27), oklch(74% 0.14 25))",
  good: "light-dark(oklch(62% 0.16 150), oklch(75% 0.16 150))",

  // Under the pointer.
  tint: "light-dark(oklch(25% 0.005 70 / 3.5%), oklch(96% 0.005 85 / 4%))",

  // The shadow of a sheet on the page, and of a menu over it.
  lift: "0 1px 2px rgb(0 0 0 / 5%)",
  float:
    "0 0 0 1px light-dark(oklch(25% 0.005 70 / 10%), oklch(96% 0.005 85 / 10%)), 0 8px 24px -6px rgb(0 0 0 / 18%)",
} as const;

// Files of the site (apps/site), whose names are not hashed.
export const MARK = "/assets/icon.svg";
export const UI = "/assets/app-pages.css";
export const FONT_FACE = `@font-face {
  font-family: "Geist";
  font-weight: 100 900;
  font-display: swap;
  src: url("/assets/geist.woff2") format("woff2");
}`;
