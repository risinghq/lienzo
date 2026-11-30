// The site's design tokens (apps/site/src/tokens.css). The Worker serves its
// pages without the site's stylesheet, whose file name is hashed.
export const color = {
  canvas: "#08090a",
  surface: "#111214",
  inkStrong: "#f7f8f8",
  ink: "#d0d6e0",
  inkMuted: "#8a8f98",
  line: "rgb(255 255 255 / 8%)",
  lineStrong: "rgb(255 255 255 / 14%)",
  accent: "#7c8cff",
  accentInk: "#0b0c14",
} as const;
