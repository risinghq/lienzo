import path from "node:path";
import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import {
  componentsIn,
  exported,
  find,
  pascal,
  startOf,
  type Exported,
  type Module,
  type Start,
} from "../source/component.ts";
import type { Node } from "../source/estree.ts";
import { familyOf } from "../source/family.ts";
import { insertTag, type Spot } from "../source/insert.ts";
import { importedNames, importEdit, type Import } from "../source/jsx/import.ts";
import { attributeOf } from "../source/jsx/usage.ts";
import type { Literal } from "../source/literal.ts";
import { parseLocation } from "../source/location.ts";
import { namesIn } from "../source/names.ts";
import { refuse } from "../source/refusal.ts";
import { editFile } from "./file.ts";
import { modulesOf, type Modules } from "./modules.ts";
import { registeredIn } from "./registered.ts";

type Part = Exported & { module: Module };

const isRelative = (specifier: string) => /^\.\.?(\/|$)/.test(specifier);

async function isPart(module: Module, { from, exported: name }: Import, part: Part) {
  const next = await module.open(from);
  const found = next && (await exported(next, name));

  return found?.module.file === part.module.file && found.node.start === part.node.start;
}

// Whether the module draws from the file, by an import or a registered name,
// itself or through others.
async function reaches(
  modules: Modules,
  module: Module,
  file: string,
  registered: Map<string, string>,
  seen = new Set<string>(),
): Promise<boolean> {
  if (module.file === file) return true;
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

function jsxAttribute(name: string, value: Literal | { code: string }): string {
  return typeof value === "object" ? `${name}={${value.code}}` : attributeOf(name, value);
}

function vueAttribute(prop: string, value: Literal | { code: string }): string {
  const name = prop.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  if (value === true) return name;
  if (typeof value === "string") return `${name}="${value.replaceAll('"', "&quot;")}"`;

  return `:${name}="${typeof value === "object" ? value.code : value}"`;
}

// `name` is what the file calls the component, which can be an alias.
function tagOf(family: string, name: string, component: string, { props, text }: Start): string {
  const attribute = family === "vue" ? vueAttribute : jsxAttribute;
  const written = props.map(({ name: prop, value }) => attribute(prop, value));
  const open = [name, ...written].join(" ");

  return text ? `<${open}>${component}</${name}>` : `<${open} />`;
}

// Adds the import to the code that has the new tag. The program was read from
// the source, before the tag went in.
function withImport(
  source: string,
  into: Module,
  wanted: Import,
  { code, select }: { code: string; select?: number | null },
  like: Module,
) {
  const script = into.single?.scripts.findLast(({ registers }) => registers);

  if (into.single && !script) {
    const lang = like.single?.scripts.find((one) => one.lang)?.lang;
    const { text } = importEdit("", { ...into.program, body: [] }, wanted, { like: like.source });
    const tag = familyOf(into.file) === "vue" ? "script setup" : "script";
    const block = `<${tag}${lang ? ` lang="${lang}"` : ""}>\n${text.trim()}\n</script>\n\n`;

    return { ok: true as const, code: block + code, select: shifted(select, block.length) };
  }

  const { at, text } = importEdit(source, into.program, wanted, { like: like.source, script });
  // A script can stand after the template, and then the tag has moved it.
  const isAfter = select != null && at > select;
  const to = isAfter ? at + code.length - source.length : at;

  return {
    ok: true as const,
    code: code.slice(0, to) + text + code.slice(to),
    select: isAfter ? select : shifted(select, text.length),
  };
}

const shifted = (offset: number | null | undefined, by: number) =>
  offset == null ? offset : offset + by;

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
  const family = familyOf(file);
  if (familyOf(target.file) !== family) {
    return refuse(`${target.file} cannot draw ${name}, which ${file} holds`);
  }

  const modules = modulesOf(project);
  const registered = family === "vue" ? await registeredIn(project) : new Map<string, string>();
  const module = await modules.open(file);
  const component = componentsIn(module).find((one) => one.name === name);
  if (!component) return refuse(`${file} exports no component ${name}`);
  if (await reaches(modules, module, target.file, registered)) {
    return refuse(`${name} draws what ${target.file} holds, so it would draw itself without end`);
  }

  const start = await startOf({ module, node: component.node });
  if (start.missing.length > 0) {
    return refuse(`${name} needs ${start.missing.join(", ")}, which only its code can give it`);
  }

  const part = { ...component, module };
  const into = await modules.open(target.file);
  const wanted = await importOf(project, modules, into, part, registered.get(file));
  if ("reason" in wanted) return wanted;

  const scripts = into.single?.scripts ?? [];
  if (!wanted.present && scripts.length > 0 && !scripts.some(({ registers }) => registers)) {
    return refuse(`${target.file} has no <script setup>, where an import names a component`);
  }

  return editFile(
    project,
    target.file,
    (source) => {
      const patch = insertTag(source, target, tagOf(family, wanted.name, name, start), spot);

      return !patch.ok || wanted.present ? patch : withImport(source, into, wanted, patch, module);
    },
    at,
  );
}

// How the file names the component: by an import it has, by the name the
// framework registers it under, or by an import to add.
async function importOf(
  project: Project,
  modules: Modules,
  into: Module,
  part: Part,
  registered?: string,
) {
  for (const one of importedNames(into.program)) {
    if (await isPart(into, one, part)) return { ...one, present: true };
  }

  const name = registered ?? part.name;
  if (isUsed(into.program, name) || (await find(into, name))) {
    return refuse(`${into.file} already uses the name ${name} for something else`);
  }
  if (registered) return { from: "", exported: "default", name, present: true };
  const files = await sourceFiles(project.root, ".tsx", ".jsx", ".ts", ".vue", ".svelte");
  const used = await usedElsewhere(modules, files, part);
  if (used && (await modules.resolve(into.file, used.from))) return { ...used, present: false };

  const from = await specifierFor(modules, files, into, part.module.file);

  return { from, exported: part.exported, name, present: false };
}
