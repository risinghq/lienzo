import path from "node:path";
import { exported, pascal, readModule, type Exported, type Module } from "../source/component.ts";
import { familyOf } from "../source/family.ts";
import { importedNames, importEdit, type Import } from "../source/jsx/import.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import type { Modules } from "./modules.ts";

export type Part = Exported & { module: Module };

export const isRelative = (specifier: string) => /^\.\.?(\/|$)/.test(specifier);

// Whether an import of the module names the component.
export async function isPart(module: Module, { from, exported: name }: Import, part: Part) {
  const next = await module.open(from);
  const found = next && (await exported(next, name));

  return found?.module.file === part.module.file && found.node.start === part.node.start;
}

// Whether the module draws from the file, by an import or a registered name,
// itself or through others.
export async function reaches(
  modules: Modules,
  module: Module,
  file: string,
  registered: Map<string, string>,
  seen = new Set<string>(),
): Promise<boolean> {
  if (module.file === file) return true;
  // An installed package draws nothing of the project.
  if (path.isAbsolute(module.file)) return false;
  if (seen.has(module.file)) return false;
  seen.add(module.file);

  const tags = new Set(module.single?.tags.map(pascal));
  const named = [...registered].filter(([, name]) => tags.has(name)).map(([one]) => one);
  const imported = [...new Set(importedNames(module.program).map((one) => one.from))];
  const next = [
    ...imported.map((from) => module.open(from)),
    // The table can name a file that is gone.
    ...named.map((one) => modules.open(one).catch(() => undefined)),
  ];

  for (const other of await Promise.all(next)) {
    if (other && (await reaches(modules, other, file, registered, seen))) return true;
  }

  return false;
}

const bare = (file: string) => file.replace(/\.[cm]?[jt]sx?$/, "");

// The start of an alias and of the folder it stands for: `@/` and `src/`, from
// `@/lib/date` and `src/lib/date.ts`.
function aliasIn(specifier: string, file: string): { alias: string; folder: string } {
  const named = bare(specifier).split("/");
  const real = bare(file).split("/");
  if (real.at(-1) === "index" && named.at(-1) !== "index") real.pop();

  while (named.length > 1 && real.length > 0 && named.at(-1) === real.at(-1)) {
    named.pop();
    real.pop();
  }

  return { alias: `${named.join("/")}/`, folder: real.map((part) => `${part}/`).join("") };
}

// The specifiers of a file that name others of the project.
async function specifiersIn(modules: Modules, module: Module) {
  const names = new Set(importedNames(module.program).map(({ from }) => from));
  const found = await Promise.all(
    [...names].map(async (from) => ({ from, file: await modules.resolve(module.file, from) })),
  );

  return found.flatMap(({ from, file }) => (file === undefined ? [] : [{ from, file }]));
}

type Named = { from: string; file: string };

// The ending a specifier for the file takes where others are written as these.
function endingFor(file: string, known: Named[]): string {
  if (bare(file) === file) return "";
  const extension = known.map(({ from }) => /\.[cm]?[jt]sx?$/.exec(from)?.[0]).find(Boolean);
  if (!extension) return "";

  return extension.startsWith(".j") ? path.extname(file).replace(".t", ".j") : path.extname(file);
}

function relativeTo(target: string, file: string): string {
  const relative = path.posix.relative(path.posix.dirname(target), bare(file));

  return relative.startsWith(".") ? relative : `./${relative}`;
}

// The file by an alias these specifiers use, where one reaches it.
async function aliased(modules: Modules, target: Module, file: string, known: Named[]) {
  for (const { from, file: named } of known.filter((one) => !isRelative(one.from))) {
    const { alias, folder } = aliasIn(from, named);
    if (!file.startsWith(folder)) continue;

    const specifier = alias + bare(file.slice(folder.length)) + endingFor(file, known);
    if ((await modules.resolve(target.file, specifier)) === file) return specifier;
  }

  return undefined;
}

// A specifier for the component's file, written the way the file it goes in
// names others. Where that says nothing, or the path climbs far, it is written
// by the alias the rest of the project uses, if it has one.
export async function specifierFor(
  modules: Modules,
  files: string[],
  target: Module,
  file: string,
) {
  const own = await specifiersIn(modules, target);
  const relative = relativeTo(target.file, file);
  const isNear = own.length > 0 && !relative.startsWith("../../");

  const alias = await aliased(modules, target, file, own);
  if (alias) return alias;
  if (isNear) return relative + endingFor(file, own);

  let style = own;
  for (const other of files) {
    const module = await modules.open(other).catch(() => undefined);
    const known = module ? await specifiersIn(modules, module) : [];
    const found = await aliased(modules, target, file, known);
    if (found) return found;
    if (style.length === 0) style = known;
  }

  return relative + endingFor(file, style);
}

// Code and the offsets of the elements it leaves selected.
type Selected = { code: string; select: number[] };

const FENCE = "---";

// The block that holds a first import, for a file with no script to take it.
function blockOf(file: string, text: string, lang: string | undefined): string {
  const family = familyOf(file);
  if (family === "astro") return `${FENCE}\n${text}\n${FENCE}\n\n`;

  const tag = family === "vue" ? "script setup" : "script";

  return `<${tag}${lang ? ` lang="${lang}"` : ""}>\n${text}\n</script>\n\n`;
}

// Adds an import to the code of a file, written the way the file or else the
// module `like` writes its own.
export function addImport(
  file: string,
  { code, select }: Selected,
  wanted: Import,
  like: Module,
): ({ ok: true } & Selected) | Refusal {
  const { program, single } = readModule(file, code);
  const script = single?.scripts.findLast(({ registers }) => registers);

  if (single && !script) {
    if (single.scripts.length > 0) {
      return refuse(`${file} has no <script setup>, where an import names a component`);
    }

    const lang = like.single?.scripts.find((one) => one.lang)?.lang;
    const { text } = importEdit("", { ...program, body: [] }, wanted, { like: like.source });
    const block = blockOf(file, text.trim(), lang);

    return { ok: true, code: block + code, select: select.map((offset) => offset + block.length) };
  }

  const { at, text } = importEdit(code, program, wanted, { like: like.source, script });

  return {
    ok: true,
    code: code.slice(0, at) + text + code.slice(at),
    // A script can stand after the template, and then the element stays.
    select: select.map((offset) => (at > offset ? offset : offset + text.length)),
  };
}
