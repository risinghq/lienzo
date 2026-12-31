import { __unstable__loadDesignSystem } from "@tailwindcss/node";
import path from "node:path";
import { isSameIn, type DesignSystem } from "../source/style.ts";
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

type Loaded = {
  stamp: string;
  system: Promise<DesignSystem>;
  names: Canonicalizer;
  isIndexed: boolean;

  // The last design with an index, which answers until this one has its own.
  before: Loaded | undefined;
};

const IMPORT = /@(?:import|reference)\s+["']([^"']+)["']/g;

const nameOf = (file: string) => path.posix.basename(file, ".css");

// The entry and the stylesheets it can import, through others too. An import is
// matched by its file's name alone, so one through an alias counts, and a
// stylesheet that only shares the name costs a reload and nothing else.
function importedFrom(entry: Stylesheet, all: Stylesheet[]): Set<Stylesheet> {
  const reached = new Set([entry]);

  for (const { source } of reached) {
    const names = new Set([...source.matchAll(IMPORT)].map(([, file]) => nameOf(file!)));
    for (const sheet of all) if (names.has(nameOf(sheet.file))) reached.add(sheet);
  }

  return reached;
}

// Kept until the entry or a stylesheet it imports changes. An edit in any other
// stylesheet, such as a CSS module, must not throw away Tailwind's index, which
// takes seconds to build.
const loaded = new Map<string, Loaded>();

function load(project: Project, entry: Stylesheet, all: Stylesheet[]): Loaded {
  const absolute = path.join(project.root, entry.file);
  const stamp = [...importedFrom(entry, all)]
    .map((sheet) => `${sheet.file}\n${sheet.source}`)
    .join("\n");

  const held = loaded.get(absolute);
  if (held?.stamp === stamp) return held;

  const before = held?.isIndexed ? held : held?.before;
  if (held !== before) held?.names.close();

  const base = path.dirname(absolute);
  const next: Loaded = {
    stamp,
    system: __unstable__loadDesignSystem(entry.source, { base }),
    names: canonicalizer({ source: entry.source, base }, () => {
      next.isIndexed = true;
      next.before?.names.close();
      next.before = undefined;
    }),
    isIndexed: false,
    before,
  };
  loaded.set(absolute, next);
  if (before) next.names.warm();

  return next;
}

// The name Tailwind prefers for `written`. A theme edit changes few classes, so
// the design before it still names one that means the same in both. A class it
// has no name for may have one now, and waits for the new index.
async function canonicalIn(design: Loaded, written: string): Promise<string> {
  const { before, names } = design;
  if (!before) return names.canonical(written);

  const [name, old, system] = await Promise.all([
    before.names.canonical(written),
    before.system,
    design.system,
  ]);
  const isNamed = !name.endsWith("]");
  const holds = isNamed && [written, name].every((one) => isSameIn(old, system, one));

  return holds ? name : names.canonical(written);
}

const entriesOf = (all: Stylesheet[]) => all.filter((sheet) => ENTRY.test(sheet.source));

// The design of the stylesheet nearest `file`: its theme, its utilities and
// its variants.
//
// The engine is lienzo's copy of Tailwind; `@import "tailwindcss"` and the
// project's plugins resolve from the stylesheet's folder, so the theme is the
// project's.
export async function designOf(project: Project, file: string): Promise<Design | undefined> {
  return (await designsOf(project))(file);
}

// `designOf` for many files, which finds the stylesheets once.
export async function designsOf(
  project: Project,
): Promise<(file: string) => Promise<Design | undefined>> {
  const all = await stylesheets(project.root);
  const found = entriesOf(all);

  return async (file) => {
    if (found.length === 0) return undefined;

    const entry = found.reduce((best, next) =>
      shared(next.file, file) > shared(best.file, file) ? next : best,
    );
    const design = load(project, entry, all);

    return {
      system: await design.system,
      warm: design.names.warm,
      canonical: (written) => canonicalIn(design, written),
    };
  };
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
