import type { Manifest } from "./manifest.ts";

export type Comparison = {
  // Frames in both captures whose PNGs differ.
  changed: string[];
  added: string[];
  removed: string[];
  unchanged: string[];
};

// What changed between a baseline capture and a head capture. The PNGs of two
// renderers are not compared, so a pair that differs there is refused.
export function compare(base: Manifest, head: Manifest): Comparison | { refused: string } {
  if (base.renderer !== head.renderer) {
    return { refused: `the baseline was drawn by ${base.renderer}, the head by ${head.renderer}` };
  }

  const keys = (manifest: Manifest) => Object.keys(manifest.frames).sort();
  const inBoth = keys(head).filter((key) => key in base.frames);

  return {
    changed: inBoth.filter((key) => base.frames[key]!.png !== head.frames[key]!.png),
    unchanged: inBoth.filter((key) => base.frames[key]!.png === head.frames[key]!.png),
    added: keys(head).filter((key) => !(key in base.frames)),
    removed: keys(base).filter((key) => !(key in head.frames)),
  };
}

export type Check = { conclusion: "success" | "neutral"; title: string; summary: string };

// The status a host shows for a comparison. Changed frames are for a person to
// look at, so they never fail a check.
export function checkOf(comparison: Comparison, page?: string): Check {
  const { changed, added, removed } = comparison;
  const count = changed.length + added.length + removed.length;
  const title =
    count === 0 ? "No frames changed" : `${count} frame${count === 1 ? "" : "s"} changed`;
  const lines = [
    ...changed.map((key) => `- changed ${key}`),
    ...added.map((key) => `- added ${key}`),
    ...removed.map((key) => `- removed ${key}`),
    ...(page && count > 0 ? ["", page] : []),
  ];

  return { conclusion: count === 0 ? "success" : "neutral", title, summary: lines.join("\n") };
}
