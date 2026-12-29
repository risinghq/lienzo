import { sourceFiles } from "../project/files.ts";
import type { ComponentData, InsertableData, PropData, Result } from "../protocol.ts";
import { componentsIn, propsOf, startOf, type Declared } from "../source/component.ts";
import { patchUsage, usageAt, type Usage } from "../source/jsx/usage.ts";
import { TEMPLATES } from "../source/language.ts";
import { parseLiteral } from "../source/literal.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import { versionOf } from "../source/version.ts";
import { need, type Command, type Params } from "./command.ts";
import { edit, open } from "./file.ts";
import { modulesOf } from "./modules.ts";

function propsData(stated: Usage["props"], declared: Declared[]): PropData[] {
  const held = new Map(stated.map((prop) => [prop.name, prop.value]));
  const stateOf = (name: string) => {
    if (!held.has(name)) return "absent";

    return held.get(name) === null ? "computed" : "stated";
  };

  // A prop the types leave out keeps the kind of the value it has.
  const known = new Set(declared.map(({ name }) => name));
  const others = [...held].flatMap(([name, value]) =>
    known.has(name) || name === "key"
      ? []
      : [
          {
            name,
            kind: value === null ? null : (typeof value as Declared["kind"]),
            fallback: null,
          },
        ],
  );

  return [...declared, ...others].map(({ name, kind, fallback }) => ({
    name,
    kind,
    state: stateOf(name),
    value: held.get(name) ?? null,
    fallback,
  }));
}

function outdated(params: Params, file: string, source: string): Refusal | undefined {
  if (params.version === undefined || params.version === versionOf(source)) return undefined;

  return refuse(`${file} changed since the page drew this component`);
}

const AT = "location of the component's tag, file:line:column";
const VERSION =
  "the version of the file the page drew the tag from, as the canvas reads it; a file changed since is refused";

export const componentGet: Command = {
  name: "component.get",
  does: "Reads the props a component's tag states and the ones its source declares, with the values each takes, such as cva variants. JSX only.",
  params: { at: AT },
  optional: { version: VERSION },
  reads: true,

  async run(project, params): Promise<Result> {
    const { location, source } = await open(project, need(params, "at"));
    const old = outdated(params, location.file, source);
    if (old) return old;

    const usage = usageAt(source, location);
    if (!usage.ok) return usage;

    const found = await propsOf(await modulesOf(project).open(location.file), usage.name);
    const data: ComponentData = {
      name: usage.name,
      file: found?.file ?? null,
      props: propsData(usage.props, found?.props ?? []),
    };

    return { ok: true, changed: [], data };
  },
};

export const componentSet: Command = {
  name: "component.set",
  does: "Sets one prop of a component where it is used, or takes the prop out when value is left out. Refuses a computed prop. JSX only.",
  params: { at: AT, name: "the prop's name" },
  optional: { value: "the new value, as JSON: a string, number or boolean", version: VERSION },

  async run(project, params): Promise<Result> {
    const name = need(params, "name");
    const value = params.value === undefined ? undefined : parseLiteral(params.value);

    return edit(
      project,
      need(params, "at"),
      (source, location) =>
        outdated(params, location.file, source) ?? patchUsage(source, location, name, value),
    );
  },
};

// Stories and tests, and the files a Next or file router draws by their name.
const NOT_PARTS = /\.(stories|story|test|spec)\.\w+$|(^|\/)(__tests__|pages)\//;
const ROUTE_FILE =
  /(^|\/)app\/(.*\/)?(page|layout|template|loading|error|global-error|not-found|default)\.[jt]sx$/;

// What Vue, Nuxt, Svelte or Astro draws every page in, and SvelteKit's own
// files.
const AROUND_PAGES = /(^|\/)(layouts\/.*\.(vue|astro)|(app|error)\.vue|(app|\+.*)\.svelte)$/i;

export const componentList: Command = {
  name: "component.list",
  does: "Lists the components the project's JSX, Vue, Svelte and Astro files export, which element.insert can place. `missing` names the required props lienzo cannot make up.",
  params: {},
  reads: true,

  async run(project): Promise<Result> {
    const modules = modulesOf(project);
    const files = (await sourceFiles(project.root, ...TEMPLATES)).filter(
      (file) => ![NOT_PARTS, ROUTE_FILE, AROUND_PAGES].some((one) => one.test(file)),
    );

    const listed = await Promise.all(
      files.map(async (file): Promise<InsertableData[]> => {
        // A file that does not parse has nothing to place, and hides no other.
        const module = await modules.open(file).catch(() => undefined);
        if (!module) return [];

        return Promise.all(
          componentsIn(module).map(async ({ name, node }) => {
            const { missing } = await startOf({ module, node });
            return { name, file, missing };
          }),
        );
      }),
    );
    const data = listed.flat().sort((one, other) => one.name.localeCompare(other.name));

    return { ok: true, changed: [], data };
  },
};
