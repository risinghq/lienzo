import path from "node:path";
import { locate } from "../project/address.ts";
import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { CodeData, Result } from "../protocol.ts";
import { declared, exportOf, pascal, type Module } from "../source/component.ts";
import { familyOf } from "../source/family.ts";
import type { Spot } from "../source/insert.ts";
import { importsIn, type Import } from "../source/jsx/import.ts";
import { languageOf, TEMPLATES, type Element } from "../source/language.ts";
import { fileOf } from "../source/location.ts";
import { codeOf, pasteCode, type Pasted } from "../source/paste.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import { chainOf } from "../source/region.ts";
import { declaredIn } from "../source/scope.ts";
import { AT, need, type Command } from "./command.ts";
import { editFile, open } from "./file.ts";
import { addImport, isRelative, reaches, specifierFor } from "./imports.ts";
import { modulesOf, type Modules } from "./modules.ts";
import { registeredIn } from "./registered.ts";

function addressesIn(text: string): string[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || parsed.some((at) => typeof at !== "string")) {
    throw new Error("with is a JSON array of addresses");
  }

  return parsed as string[];
}

export const elementCode: Command = {
  name: "element.code",
  does: "Reads an element's code and the file it is from, which element.paste takes.",
  params: { at: AT },
  optional: { with: "a JSON array of the addresses of more elements of the file" },
  reads: true,

  async run(project, params) {
    const { location, source } = await open(project, need(params, "at"));
    const others = addressesIn(params.with ?? "[]");
    if (others.some((at) => fileOf(at) !== location.file)) {
      return refuse("the elements are in several files, and one copy is of one file");
    }

    const read = codeOf(source, [location, ...others.map((at) => locate(project, at, source))]);
    if (!read.ok) return read;

    const data: CodeData = { code: read.code, from: location.file };

    return { ok: true, changed: [], data };
  },
};

// Where pasted code came from and where it goes.
type Move = { project: Project; modules: Modules; origin: Module; target: Module };

const givenBy = ({ program, single }: Module) => [
  ...declaredIn(program),
  ...(single?.gives?.(program) ?? []),
];

// Every name the code of a file sets, in its script or around its markup.
function setIn(module: Module): Set<string> {
  const found = languageOf(module.file);
  const elements = found.ok ? found.language.elements(module.file, module.source) : [];
  const regions = new Set(elements.flatMap(({ region }) => chainOf(region)));

  return new Set([...givenBy(module), ...[...regions].flatMap((region) => [...region.binds()])]);
}

// The names the pasted elements read and leave to the code around them.
function needsOf(origin: Module, added: Element[]): string[] {
  const own = new Set(added.flatMap((element) => [...element.binds()]));
  const read = new Set(added.flatMap((element) => [...element.reads()]));

  return [...setIn(origin)].filter((name) => read.has(name) && !own.has(name));
}

// The pasted tags that name a component.
function tagsIn({ all, added }: Pasted): Set<string> {
  const held = all.filter((one) =>
    added.some(({ start, end }) => one.start >= start && one.end <= end),
  );

  return new Set(
    held.filter(({ host }) => !host).flatMap(({ name }) => [name.split(".")[0]!, pascal(name)]),
  );
}

// A relative specifier of one file as another writes it, its ending kept.
function rebased(from: string, origin: string, target: string): string {
  const named = path.posix.join(path.posix.dirname(origin), from);
  const relative = path.posix.relative(path.posix.dirname(target), named);

  return relative.startsWith(".") ? relative : `./${relative}`;
}

// What tells one module from another: its file, or its name for a package.
async function moduleKey(modules: Modules, file: string, from: string): Promise<string> {
  const found = await modules.locate(file, from.replace(/\?.*$/, ""));
  if (found) return found;

  return isRelative(from) ? path.posix.join(path.posix.dirname(file), from) : from;
}

// How the target imports what the origin imports as `one`.
async function carried({ modules, origin, target }: Move, one: Import): Promise<Import> {
  if (isRelative(one.from)) return { ...one, from: rebased(one.from, origin.file, target.file) };

  const file = await modules.locate(origin.file, one.from);
  const isSame = !file || (await modules.locate(target.file, one.from)) === file;

  // Another package of the repository can lack the alias.
  return isSame ? one : { ...one, from: rebased(file, "package.json", target.file) };
}

// How the target imports what the origin itself declares under the name.
async function fromOrigin(move: Move, name: string): Promise<Import | undefined> {
  const { project, modules, origin, target } = move;
  const exported = origin.single ? undefined : exportOf(origin, name);
  if (!exported) return undefined;

  const files = await sourceFiles(project.root, ".tsx", ".jsx", ".ts");
  const from = await specifierFor(modules, files, target, origin.file);
  const type = /^TS(?!Enum)/.test(declared(origin, name)?.type ?? "");

  return { from, exported, name, type };
}

async function isSameImport({ modules, origin, target }: Move, one: Import, held: Import) {
  const from = await moduleKey(modules, origin.file, one.from);

  return (
    one.exported === held.exported && from === (await moduleKey(modules, target.file, held.from))
  );
}

type Need = { ok: true; add?: Import };

// Whether the target has what the pasted code means by a name, and the import
// that brings it where one can.
async function needOf(move: Move, name: string, scope: Set<string>): Promise<Need | Refusal> {
  const { origin, target } = move;
  const imported = importsIn(origin.program).find((one) => one.name === name);
  const held = importsIn(target.program).find((one) => one.name === name);
  const taken = refuse(`${target.file} already uses the name ${name} for something else`);

  if (origin.file === target.file) {
    return scope.has(name)
      ? { ok: true }
      : refuse(`it uses \`${name}\`, which the code around its old place sets`);
  }

  if (imported) {
    if (held) return (await isSameImport(move, imported, held)) ? { ok: true } : taken;

    return scope.has(name) ? taken : { ok: true, add: await carried(move, imported) };
  }

  // A loop's `item` means the item of the loop it is put in.
  if (scope.has(name)) return { ok: true };

  const add = await fromOrigin(move, name);

  return add ? { ok: true, add } : refuse(`it uses \`${name}\`, which ${origin.file} sets`);
}

// Whether the import brings a component that draws the target.
async function drawsTarget(move: Move, { from }: Import): Promise<boolean> {
  const { project, modules, target } = move;
  const file = await modules.resolve(target.file, from);
  const module = file && (await modules.open(file).catch(() => undefined));
  if (!module) return false;

  const registered = familyOf(target.file) === "vue" ? await registeredIn(project) : new Map();

  return reaches(modules, module, target.file, registered);
}

async function importsFor(move: Move, pasted: Pasted): Promise<Import[] | Refusal> {
  const around = chainOf(pasted.added[0]!.region).flatMap((region) => [...region.binds()]);
  const scope = new Set([...givenBy(move.target), ...around]);
  const tags = tagsIn(pasted);
  const found: Import[] = [];

  for (const name of needsOf(move.origin, pasted.added)) {
    const need = await needOf(move, name, scope);
    if (!need.ok) return need;
    if (!need.add) continue;

    if (tags.has(name) && (await drawsTarget(move, need.add))) {
      const { file } = move.target;
      return refuse(`${name} draws what ${file} holds, so it would draw itself without end`);
    }
    found.push(need.add);
  }

  return found;
}

const SPOTS: Spot[] = ["before", "after", "inside"];

export const elementPaste: Command = {
  name: "element.paste",
  title: () => "Paste elements",
  does: "Puts the code of one or more elements next to an element or in it as its last children, and returns the first one's location as `at`. The file gets the imports the code needs.",
  params: { at: AT, code: "whole elements, as element.code gives them", place: SPOTS.join(", ") },
  optional: { from: "the file the code is from, when it is not the one of `at`" },

  async run(project, params): Promise<Result> {
    const at = need(params, "at");
    const code = need(params, "code");
    const spot = SPOTS.find((one) => one === params.place);
    if (!spot) throw new Error(`place "${params.place}" is not one of ${SPOTS.join(", ")}`);

    const file = fileOf(at);
    const from = params.from ?? file;
    if (!TEMPLATES.includes(path.extname(from)) || familyOf(from) !== familyOf(file)) {
      return refuse(`${file} cannot draw what ${from} holds`);
    }

    const modules = modulesOf(project);
    const target = await modules.open(file);
    const origin = await modules.open(from);
    const pasted = pasteCode(target.source, locate(project, at, target.source), code, spot);
    if (!pasted.ok) return pasted;

    const imports = await importsFor({ project, modules, origin, target }, pasted);
    if (!Array.isArray(imports)) return imports;

    let patch: { ok: true; code: string; select: number } = pasted;
    for (const wanted of imports) {
      const added = addImport(file, patch, wanted, origin);
      if (!added.ok) return added;
      patch = added;
    }
    const { code: after, select } = patch;

    return editFile(
      project,
      file,
      (source) =>
        source === target.source
          ? { ok: true, code: after, select }
          : refuse(`${file} changed while the paste was made`),
      at,
    );
  },
};
