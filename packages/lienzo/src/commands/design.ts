import { isAbsolute } from "node:path";
import { addressesIn } from "../project/address.ts";
import { designsOf } from "../project/design.ts";
import { sourceFiles } from "../project/files.ts";
import { frameworkOf, packageOf } from "../project/installed.ts";
import type { Project } from "../project/project.ts";
import type { ComponentPart, DesignData, PartUse, Result, TokenPart } from "../protocol.ts";
import { componentsIn, find, PASCAL, type Module } from "../source/component.ts";
import { importedNames } from "../source/jsx/import.ts";
import { languageOf, TEMPLATES, type Element } from "../source/language.ts";
import { positionsIn } from "../source/location.ts";
import { classReader, readingsIn, rulesIn } from "../source/reads.ts";
import { need, type Command } from "./command.ts";
import { isPlaceable } from "./component.ts";
import { read } from "./file.ts";
import { modulesOf } from "./modules.ts";
import { declared } from "./token.ts";

const SCRIPTS = [".ts", ".js", ".mjs"];
const NOT_DRAWN = /\.d\.ts$|\.(test|spec|config)\.\w+$|(^|\/)__tests__\//;

type Source = { file: string; source: string; elements: Element[] };

// Where something is used. A list only counts these, so the line and the
// address are worked out for the part that is asked about.
type Spot = { source: Source; offset: number; element?: Element };

// A token or a component with every place that uses it. `key` tells apart two
// components of one name.
type Part<Data> = { data: Omit<Data, "uses">; spots: Spot[] };

const tokenPart = (data: Omit<TokenPart, "uses">): Part<TokenPart> => ({ data, spots: [] });

const componentPart = (data: Omit<ComponentPart, "uses">): Part<ComponentPart> => ({
  data,
  spots: [],
});

// A file that does not parse has no elements to name, and hides no other.
function elementsOf(file: string, source: string): Element[] {
  const found = languageOf(file);
  if (!found.ok) return [];

  try {
    return found.language.elements(file, source);
  } catch {
    return [];
  }
}

async function sourcesOf(project: Project): Promise<Source[]> {
  const files = await sourceFiles(project.root, ".css", ...TEMPLATES, ...SCRIPTS);
  const drawn = files.filter((file) => !NOT_DRAWN.test(file));

  return Promise.all(
    drawn.map(async (file) => {
      const { source } = await read(project, file);

      return { file, source, elements: elementsOf(file, source) };
    }),
  );
}

const elementAround = ({ elements }: Source, offset: number) =>
  elements.findLast(({ start, end }) => start <= offset && offset < end);

const folderOf = (file: string) => file.slice(0, file.lastIndexOf("/") + 1);

// Gives the tokens each file's classes read. They are those of the stylesheet
// nearest the file.
async function classReaders(project: Project, tokens: Map<string, string>) {
  if (!project.tailwind) return async () => () => [];
  const designFor = await designsOf(project);

  return async (folder: string): Promise<(name: string) => string[]> => {
    const design = await designFor(folder);

    return design ? classReader(design.system, tokens) : () => [];
  };
}

async function tokenParts(project: Project, sources: Source[]): Promise<Part<TokenPart>[]> {
  const bases = (await declared(project)).filter(({ theme }) => theme === undefined);
  const parts = new Map(
    bases.map(({ name, value, file }) => [name, tokenPart({ key: name, name, value, file })]),
  );
  if (parts.size === 0) return [];

  const readerFor = await classReaders(
    project,
    new Map(bases.map(({ name, value }) => [name, value])),
  );

  for (const [folder, near] of Map.groupBy(sources, ({ file }) => folderOf(file))) {
    const reads = await readerFor(folder);

    for (const source of near) {
      const { variables, words } = readingsIn(source.file, source.source);
      const byClass = words.flatMap(({ name, offset }) =>
        reads(name).map((token) => ({ name: token, offset })),
      );

      // An element uses a token once, however many of its classes read it.
      const seen = new Set<string>();
      for (const { name, offset } of [...variables, ...byClass]) {
        const part = parts.get(name);
        if (!part) continue;

        const element = elementAround(source, offset);
        const id = `${name} ${element?.start ?? offset}`;
        if (!seen.has(id)) part.spots.push({ source, offset, element });
        seen.add(id);
      }
    }
  }

  return [...parts.values()];
}

const keyOf = (file: string, start: number) => `${file}:${start}`;

// Where a tag's component comes from: the project's own by where it is
// declared, or the package it is imported from. Nuxt and Astro draw components
// a file does not import, which a name only one component has still tells.
async function originOf(
  module: Module,
  name: string,
  byName: Map<string, Part<ComponentPart>[]>,
): Promise<{ key: string; from?: string } | undefined> {
  const base = name.split(".")[0]!;
  const from = importedNames(module.program).find((one) => one.name === base)?.from;
  const found = await find(module, name).catch(() => undefined);
  if (found && !isAbsolute(found.module.file)) {
    return { key: keyOf(found.module.file, found.node.start) };
  }

  const owner = from && packageOf(from);
  if (owner && !frameworkOf(owner)) return { key: `${owner} ${name}`, from: owner };
  if (from) return undefined;

  const [only, ...others] = byName.get(name) ?? [];
  return only && others.length === 0 ? { key: only.data.key } : undefined;
}

async function componentParts(project: Project, sources: Source[]): Promise<Part<ComponentPart>[]> {
  const modules = modulesOf(project);
  const parts = new Map<string, Part<ComponentPart>>();

  const opened = await Promise.all(
    sources
      .filter(({ elements }) => elements.length > 0)
      .map(async (source) => ({
        source,
        module: await modules.open(source.file).catch(() => undefined),
      })),
  );

  for (const { module, source } of opened) {
    const { file } = source;
    if (!module || !isPlaceable(file)) continue;

    for (const { name, node } of componentsIn(module)) {
      const key = keyOf(file, node.start);
      parts.set(key, componentPart({ key, name, file }));
    }
  }
  const byName = Map.groupBy([...parts.values()], ({ data }) => data.name);

  for (const { module, source } of opened) {
    const tags = source.elements.filter(({ name }) => PASCAL.test(name.split(".")[0]!));
    if (!module) continue;

    for (const [name, elements] of Map.groupBy(tags, (tag) => tag.name)) {
      const origin = await originOf(module, name, byName);
      if (!origin) continue;

      const { key, from } = origin;
      if (from && !parts.has(key)) {
        parts.set(key, componentPart({ key, name, from }));
      }
      const spots = elements.map((element) => ({ source, offset: element.start, element }));
      parts.get(key)?.spots.push(...spots);
    }
  }

  return [...parts.values()];
}

async function partsOf(project: Project) {
  const sources = await sourcesOf(project);
  const [tokens, components] = await Promise.all([
    tokenParts(project, sources),
    componentParts(project, sources),
  ]);

  return { tokens, components };
}

// The class or the variable written at an offset.
const wordAt = (source: string, offset: number) =>
  /^(--[\w-]+|[^\s"'`]+)/.exec(source.slice(offset, offset + 200))?.[0] ?? "";

// The line of each spot, and the element or the CSS rule there. A class kept in
// a constant is in neither, so it is named itself.
function placesOf(project: Project, spots: Spot[]): PartUse[] {
  return [...Map.groupBy(spots, ({ source }) => source)].flatMap(([one, held]) => {
    const { file, source, elements } = one;
    const positionOf = positionsIn(source);
    const addressOf = elements.length > 0 ? addressesIn(project, file, source) : undefined;
    const ruleAt = file.endsWith(".css") ? rulesIn(file, source) : () => "";

    return held.map(({ offset, element }) => {
      const within = element?.name ?? (ruleAt(offset) || wordAt(source, offset));
      const place = { file, ...positionOf(offset), within };

      return element && addressOf ? { ...place, at: addressOf(element.start) } : place;
    });
  });
}

export const designList: Command = {
  name: "design.list",
  does: "Lists the project's design system as its source states it: the design tokens, its own components and the ones it uses from packages, each with how many places use it. A Tailwind class counts as a use of the tokens it reads.",
  params: {},
  reads: true,

  async run(project): Promise<Result> {
    const { tokens, components } = await partsOf(project);
    const data: DesignData = {
      tokens: tokens.map(({ data, spots }) => ({ ...data, uses: spots.length })),
      components: components.map(({ data, spots }) => ({ ...data, uses: spots.length })),
    };

    return { ok: true, changed: [], data };
  },
};

export const designUses: Command = {
  name: "design.uses",
  does: "Lists the places that use one token or component: the file and line, and the element or CSS rule there.",
  params: { key: "the token's name, or the component's `key` as design.list gives it" },
  reads: true,

  async run(project, params): Promise<Result> {
    const key = need(params, "key");
    const { tokens, components } = await partsOf(project);
    const part = [...tokens, ...components].find(({ data }) => data.key === key);
    if (!part) return { ok: false, reason: `the project has no token or component "${key}"` };

    return { ok: true, changed: [], data: placesOf(project, part.spots) };
  },
};
