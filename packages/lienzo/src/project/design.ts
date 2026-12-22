import { __unstable__loadDesignSystem } from "@tailwindcss/node";
import path from "node:path";
import type { DesignSystem } from "../source/style.ts";
import { canonicalizer, type Canonicalizer } from "./canonical.ts";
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

// Tailwind as one stylesheet of the project configures it.
export type Design = { system: DesignSystem } & Pick<Canonicalizer, "warm" | "canonical">;

type Loaded = { stamp: string; system: Promise<DesignSystem>; names: Canonicalizer };

// Kept until any stylesheet of the project changes, since an entry can import
// the theme from another file.
const loaded = new Map<string, Loaded>();

function load(project: Project, entry: Stylesheet, all: Stylesheet[]): Loaded {
  const absolute = path.join(project.root, entry.file);
  const stamp = all.map((sheet) => `${sheet.file}\n${sheet.source}`).join("\n");

  const held = loaded.get(absolute);
  if (held?.stamp === stamp) return held;

  held?.names.close();
  const base = path.dirname(absolute);
  const next = {
    stamp,
    system: __unstable__loadDesignSystem(entry.source, { base }),
    names: canonicalizer({ source: entry.source, base }),
  };
  loaded.set(absolute, next);

  return next;
}

const entriesOf = (all: Stylesheet[]) => all.filter((sheet) => ENTRY.test(sheet.source));

// The design of the stylesheet nearest `file`: its theme, its utilities and
// its variants.
//
// The engine is lienzo's copy of Tailwind; `@import "tailwindcss"` and the
// project's plugins resolve from the stylesheet's folder, so the theme is the
// project's.
export async function designOf(project: Project, file: string): Promise<Design | undefined> {
  const all = await stylesheets(project.root);
  const found = entriesOf(all);
  if (found.length === 0) return undefined;

  const entry = found.reduce((best, next) =>
    shared(next.file, file) > shared(best.file, file) ? next : best,
  );
  const { system, names } = load(project, entry, all);

  return { system: await system, warm: names.warm, canonical: names.canonical };
}

// Readies the design the first edit will need. With several entries the page
// decides which, so each waits for its first selection instead.
export async function warmDesign(project: Project): Promise<void> {
  const all = await stylesheets(project.root);
  const [entry, ...others] = entriesOf(all);

  if (!entry || others.length > 0) return;

  const { system, names } = load(project, entry, all);
  await system;
  names.warm();
}
