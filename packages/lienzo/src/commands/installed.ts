import { dirname, extname, isAbsolute } from "node:path";
import {
  folderOf,
  frameworkOf,
  frameworksOf,
  installedIn,
  packageOf,
  type Installed,
} from "../project/installed.ts";
import type { InstalledData, Result } from "../protocol.ts";
import { startOf, type Module } from "../source/component.ts";
import { isNode } from "../source/estree.ts";
import { offeredBy } from "../source/offered.ts";
import type { Command } from "./command.ts";
import { modulesOf, type Modules } from "./modules.ts";
import { componentFamily } from "./place.ts";

const BUILT_IN = /^(node|bun|astro|virtual):/;

// The modules a file takes values from, the ones it passes on included.
function sourcesOf({ program }: Module): string[] {
  const statements = Array.isArray(program.body) ? program.body.filter(isNode) : [];

  return statements.flatMap(({ source, importKind, exportKind }) =>
    isNode(source) && importKind !== "type" && exportKind !== "type"
      ? [source.value as string]
      : [],
  );
}

// The packages the source of a component imports, itself or through others of
// its package, that are not installed. Types run nowhere, so they need none.
async function absentFor(
  root: string,
  module: Module,
  seen = new Set<string>(),
): Promise<string[]> {
  if (seen.has(module.file) || !isAbsolute(module.file) || module.file.includes(".d.")) return [];
  seen.add(module.file);

  // A package linked from a workspace names itself, and only the project has it.
  const isAbsent = (name: string) => !folderOf(name, dirname(module.file)) && !folderOf(name, root);

  const found = sourcesOf(module).map(async (source) => {
    const name = packageOf(source);
    if (name && !BUILT_IN.test(source) && isAbsent(name)) return [name];

    const next = await module.open(source).catch(() => undefined);
    return next ? absentFor(root, next, seen) : [];
  });

  return [...new Set((await Promise.all(found)).flat())];
}

// Whether the project has the framework a component is written in. The kind of its
// file names it, and else what the file imports.
function isDrawnBy(frameworks: Set<string>, module: Module): boolean {
  const kind = extname(module.file).slice(1);
  if (frameworkOf(kind)) return frameworks.has(kind);

  const used = sourcesOf(module).flatMap((source) => frameworkOf(packageOf(source) ?? "") ?? []);

  return used.every((framework) => frameworks.has(framework));
}

type Row = InstalledData & { declared: string; isOwn: boolean };

type Shelf = { root: string; modules: Modules; frameworks: Set<string> };

async function rowsOf(
  { root, modules, frameworks }: Shelf,
  name: string,
  from: string,
): Promise<Row[]> {
  // A module that does not parse has nothing to place, and hides no other.
  const opened = await modules.installed(from).catch(() => undefined);
  if (!opened) return [];

  const offered = await offeredBy(opened);
  const ours = offered.filter(({ module }) => isDrawnBy(frameworks, module));
  const rows = ours.map(async ({ module, node, name: component }) => ({
    name: component,
    package: name,
    from,
    family: componentFamily(module),
    missing: (await startOf({ module, node })).missing,
    absent: await absentFor(root, module),
    declared: `${module.file}:${node.start}`,
    isOwn: module.file === opened.file,
  }));

  return Promise.all(rows);
}

// A package can export a component from its own module and from one that gathers
// them all. The first brings less with it, so it is the one to import from.
function onePerComponent(rows: Row[]): InstalledData[] {
  const best = new Map<string, Row>();
  for (const row of rows) {
    const held = best.get(row.declared);
    if (!held || (row.isOwn && !held.isOwn)) best.set(row.declared, row);
  }

  return [...best.values()].map(({ declared: _declared, isOwn: _isOwn, ...row }) => row);
}

async function componentsOf(shelf: Shelf, { name, specifiers }: Installed) {
  const rows = await Promise.all(specifiers.map((from) => rowsOf(shelf, name, from)));

  return onePerComponent(rows.flat()).sort((one, other) => one.name.localeCompare(other.name));
}

export const componentInstalled: Command = {
  name: "component.installed",
  does: "Lists the components of the packages the project depends on that are written for its framework. element.insert places one with its `from`. `missing` names the required props lienzo cannot make up, and `absent` the packages it needs that are not installed.",
  params: {},
  reads: true,

  async run(project): Promise<Result> {
    const { root } = project;
    const shelf = { root, modules: modulesOf(project), frameworks: await frameworksOf(root) };
    const packages = await installedIn(root);
    const listed = await Promise.all(packages.map((one) => componentsOf(shelf, one)));

    return { ok: true, changed: [], data: listed.flat() };
  },
};
