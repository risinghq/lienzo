import path from "node:path";
import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import {
  componentsIn,
  exported,
  find,
  startOf,
  type Exported,
  type Module,
  type Start,
} from "../source/component.ts";
import type { Node } from "../source/estree.ts";
import { insertTag, type Spot } from "../source/insert.ts";
import { importedNames, importEdit, type Import } from "../source/jsx/import.ts";
import { attributeOf } from "../source/jsx/usage.ts";
import { parseLocation } from "../source/location.ts";
import { namesIn } from "../source/names.ts";
import { refuse } from "../source/refusal.ts";
import { editFile } from "./file.ts";
import { modulesOf, type Modules } from "./modules.ts";

const JSX_FILE = /\.[jt]sx$/;

type Part = Exported & { module: Module };

const isRelative = (specifier: string) => /^\.\.?(\/|$)/.test(specifier);

async function isPart(module: Module, { from, exported: name }: Import, part: Part) {
  const next = await module.open(from);
  const found = next && (await exported(next, name));

  return found?.module.file === part.module.file && found.node.start === part.node.start;
}

// Whether the module imports the file, itself or through others.
async function reaches(module: Module, file: string, seen = new Set<string>()): Promise<boolean> {
  if (module.file === file) return true;
  if (seen.has(module.file)) return false;
  seen.add(module.file);

  for (const from of new Set(importedNames(module.program).map((one) => one.from))) {
    const next = await module.open(from);
    if (next && (await reaches(next, file, seen))) return true;
  }

  return false;
}

// How the project's other files import the component by an alias, the most
// common way first.
async function usedElsewhere(modules: Modules, files: string[], part: Part) {
  const counts = new Map<string, { count: number; way: Import }>();

  for (const file of files) {
    const module = await modules.open(file).catch(() => undefined);
    const named = module ? importedNames(module.program) : [];
    for (const one of named) {
      if (isRelative(one.from) || (one.name !== part.name && one.exported !== part.exported)) {
        continue;
      }
      if (!(await isPart(module!, one, part))) continue;

      const key = `${one.from} ${one.exported}`;
      const count = (counts.get(key)?.count ?? 0) + 1;
      counts.set(key, { count, way: { ...one, name: part.name } });
    }
  }

  return [...counts.values()].sort((a, b) => b.count - a.count)[0]?.way;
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
async function specifierFor(modules: Modules, files: string[], target: Module, file: string) {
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

// `name` is what the file calls the component, which can be an alias.
function tagOf(name: string, component: string, { props, text }: Start): string {
  const written = props.map(({ name: prop, value }) =>
    typeof value === "object" ? `${prop}={${value.code}}` : attributeOf(prop, value),
  );
  const open = [name, ...written].join(" ");

  return text ? `<${open}>${component}</${name}>` : `<${open} />`;
}

const isUsed = (program: Node, name: string) => namesIn([program]).has(name);

// Writes a component's tag next to the element or inside it, with a value for
// each prop it requires, and its import where the file lacks one.
export async function placeComponent(
  project: Project,
  at: string,
  spot: Spot,
  name: string,
  file: string,
): Promise<Result> {
  const target = parseLocation(at);
  if (!JSX_FILE.test(target.file)) return refuse(`${target.file} is not a JSX file`);

  const modules = modulesOf(project);
  const module = await modules.open(file);
  const component = componentsIn(module).find((one) => one.name === name);
  if (!component) return refuse(`${file} exports no component ${name}`);
  if (await reaches(module, target.file)) {
    return refuse(`${name} draws what ${target.file} holds, so it would draw itself without end`);
  }

  const start = await startOf({ module, node: component.node });
  if (start.missing.length > 0) {
    return refuse(`${name} needs ${start.missing.join(", ")}, which only its code can give it`);
  }

  const part = { ...component, module };
  const into = await modules.open(target.file);
  const wanted = await importOf(project, modules, into, part);
  if ("reason" in wanted) return wanted;

  return editFile(
    project,
    target.file,
    (source) => {
      const patch = insertTag(source, target, tagOf(wanted.name, name, start), spot);
      if (!patch.ok || wanted.present) return patch;

      // The program was read from the same source, before the tag went in. A
      // component's markup stands after the file's imports.
      const { at, text } = importEdit(source, into.program, wanted);
      const { code, select } = patch;

      return {
        ok: true,
        code: code.slice(0, at) + text + code.slice(at),
        select: select == null ? select : select + text.length,
      };
    },
    at,
  );
}

async function importOf(project: Project, modules: Modules, into: Module, part: Part) {
  for (const one of importedNames(into.program)) {
    if (await isPart(into, one, part)) return { ...one, present: true };
  }

  const { name } = part;
  if (isUsed(into.program, name) || (await find(into, name))) {
    return refuse(`${into.file} already uses the name ${name} for something else`);
  }

  const files = await sourceFiles(project.root, ".tsx", ".jsx", ".ts");
  const used = await usedElsewhere(modules, files, part);
  if (used && (await modules.resolve(into.file, used.from))) return { ...used, present: false };

  const from = await specifierFor(modules, files, into, part.module.file);

  return { from, exported: part.exported, name, present: false };
}
