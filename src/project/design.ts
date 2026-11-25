import { __unstable__loadDesignSystem } from "@tailwindcss/node";
import path from "node:path";
import type { DesignSystem } from "../source/style.ts";
import { sourceFiles } from "./files.ts";
import type { Project } from "./project.ts";

const ENTRY = /@import\s+["']tailwindcss["']/;

type Stylesheet = { file: string; source: string };

async function stylesheets(root: string): Promise<Stylesheet[]> {
  const files = await sourceFiles(root, ".css");

  return Promise.all(
    files.map(async (file) => ({ file, source: await Bun.file(path.join(root, file)).text() })),
  );
}

function shared(a: string, b: string): number {
  const left = a.split("/");
  const right = b.split("/");
  let count = 0;

  while (count < left.length && left[count] === right[count]) count++;

  return count;
}

// A design system answers its first canonicalization in seconds, while it
// indexes every utility, and the next ones in milliseconds. It is kept until
// any stylesheet of the project changes, since an entry can import the theme
// from another file.
const loaded = new Map<string, { stamp: string; design: Promise<DesignSystem> }>();

// Tailwind as the stylesheet nearest `file` configures it: its theme, its
// utilities and its variants.
//
// The engine is lienzo's copy of Tailwind; `@import "tailwindcss"` and the
// project's plugins resolve from the stylesheet's folder, so the theme is the
// project's.
export async function designOf(project: Project, file: string): Promise<DesignSystem | undefined> {
  const all = await stylesheets(project.root);
  const found = all.filter((sheet) => ENTRY.test(sheet.source));
  if (found.length === 0) return undefined;

  const entry = found.reduce((best, next) =>
    shared(next.file, file) > shared(best.file, file) ? next : best,
  );
  const absolute = path.join(project.root, entry.file);
  const stamp = all.map((sheet) => `${sheet.file}\n${sheet.source}`).join("\n");

  const held = loaded.get(absolute);
  if (held?.stamp === stamp) return held.design;

  const design = __unstable__loadDesignSystem(entry.source, { base: path.dirname(absolute) });
  loaded.set(absolute, { stamp, design });

  return design;
}
