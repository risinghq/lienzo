import { locate } from "../project/address.ts";
import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import { find, startOf, type Module, type Start } from "../source/component.ts";
import type { Node } from "../source/estree.ts";
import { familyOf } from "../source/family.ts";
import { insertTag, type Spot } from "../source/insert.ts";
import { importedNames, type Import } from "../source/jsx/import.ts";
import { attributeOf } from "../source/jsx/usage.ts";
import type { Literal } from "../source/literal.ts";
import { fileOf } from "../source/location.ts";
import { namesIn } from "../source/names.ts";
import { offeredBy } from "../source/offered.ts";
import { refuse } from "../source/refusal.ts";
import { editFile, exists } from "./file.ts";
import { addImport, isPart, isRelative, reaches, specifierFor, type Part } from "./imports.ts";
import { modulesOf, type Modules } from "./modules.ts";
import { registeredIn } from "./registered.ts";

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

// The types of a package say what a JSX file draws, in a file of no such ending.
export const componentFamily = (module: Module) => (module.single ? familyOf(module.file) : "jsx");

const isUsed = (program: Node, name: string) => namesIn([program]).has(name);

// Writes a component's tag next to the element or inside it, with a value for
// each prop it requires, and its import where the file lacks one. `from` is a
// file of the project, or a module an installed package exports.
export async function placeComponent(
  project: Project,
  at: string,
  spot: Spot,
  name: string,
  from: string,
): Promise<Result> {
  const modules = modulesOf(project);
  const isOurs = await exists(project, from);
  const opened = await (isOurs ? modules.open(from) : modules.installed(from));
  if (!opened) return refuse(`${from} is no file of the project, and no package has it`);
  const component = (await offeredBy(opened)).find((one) => one.name === name);
  if (!component) return refuse(`${from} exports no component ${name}`);

  const { module } = component;
  const target = fileOf(at);
  const family = componentFamily(module);
  if (familyOf(target) !== family) {
    return refuse(`${target} cannot draw ${name}, which ${from} holds`);
  }

  const registered = family === "vue" ? await registeredIn(project) : new Map<string, string>();
  if (await reaches(modules, module, target, registered)) {
    return refuse(`${name} draws what ${target} holds, so it would draw itself without end`);
  }

  const start = await startOf({ module, node: component.node });
  if (start.missing.length > 0) {
    return refuse(`${name} needs ${start.missing.join(", ")}, which only its code can give it`);
  }

  const into = await modules.open(target);
  const wanted = await importOf(project, modules, into, component, {
    registered: registered.get(from),
    installed: isOurs ? undefined : from,
  });
  if ("reason" in wanted) return wanted;

  return editFile(
    project,
    target,
    (source) => {
      const tag = tagOf(family, wanted.name, name, start);
      const patch = insertTag(source, locate(project, at, source), tag, spot);
      if (!patch.ok || wanted.present) return patch;

      return addImport(target, { code: patch.code, select: patch.select! }, wanted, module);
    },
    [at],
  );
}

// How the file names the component: by an import it has, by the name the
// framework registers it under, or by an import to add. `installed` is the
// module of a package that exports it.
async function importOf(
  project: Project,
  modules: Modules,
  into: Module,
  part: Part,
  { registered, installed }: { registered?: string; installed?: string },
) {
  for (const one of importedNames(into.program)) {
    if (await isPart(into, one, part)) return { ...one, present: true };
  }

  const name = registered ?? part.name;
  if (isUsed(into.program, name) || (await find(into, name))) {
    return refuse(`${into.file} already uses the name ${name} for something else`);
  }
  if (registered) return { from: "", exported: "default", name, present: true };

  const files = await sourceFiles(project.root, ".tsx", ".jsx", ".ts", ".vue", ".svelte", ".astro");
  const used = await usedElsewhere(modules, files, part);
  if (used && (await into.open(used.from))) return { ...used, present: false };

  const from = installed ?? (await specifierFor(modules, files, into, part.module.file));

  return { from, exported: part.exported, name, present: false };
}
