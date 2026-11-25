import type { Result, StoryData } from "../protocol.ts";
import { patchArg, storyArgs, type Arg } from "../source/story.ts";
import { need, type Command } from "./command.ts";
import { editFile, read } from "./file.ts";

// The index Storybook serves at /index.json. Version 5 is the one Storybook 7
// to 10 write; another version may change these fields, so lienzo refuses it.
type Entry = {
  type: string;
  id: string;
  title: string;
  name: string;
  importPath: string;
  exportName: string;
};
type Index = { v: number; entries: Record<string, Entry> };

const VERSION = 5;

async function indexAt(site: string): Promise<Index | string> {
  const response = await fetch(new URL("index.json", site));
  // A single-page app's server answers an unknown path with its HTML page.
  const json = response.ok && response.headers.get("content-type")?.includes("json");
  const index = json ? ((await response.json()) as Partial<Index>) : undefined;

  if (!index?.entries)
    return "the dev server serves no Storybook index.json; is the dev script storybook dev?";
  if (index.v !== VERSION)
    return `Storybook index.json version ${index.v} is not ${VERSION}, the one lienzo reads`;

  return index as Index;
}

function storyOf(entry: Entry): StoryData {
  return {
    id: entry.id,
    title: entry.title,
    name: entry.name,
    file: entry.importPath.replace(/^\.\//, ""),
    export: entry.exportName,
  };
}

export const storyList: Command = {
  name: "story.list",
  does: "Lists the stories in the Storybook index the running dev server serves, with each story's file and export.",
  params: {},
  async run(project): Promise<Result> {
    if (!project.site)
      return { ok: false, reason: "no dev server serves the project; run lienzo dev" };

    const index = await indexAt(project.site);
    if (typeof index === "string") return { ok: false, reason: index };

    const stories = Object.values(index.entries).filter((entry) => entry.type === "story");

    return { ok: true, changed: [], data: stories.map(storyOf) };
  },
};

const STORY = {
  file: "the stories file, relative to the root, as story.list gives it",
  export: "the export that declares the story, as story.list gives it",
};

// A JSON string, number or boolean: the only args lienzo writes as literals.
function argOf(text: string): Arg {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`${text} is not JSON; a string arg needs its quotes`);
  }

  if (!["string", "number", "boolean"].includes(typeof value)) {
    throw new Error(`${text} is not a JSON string, number or boolean`);
  }

  return value as Arg;
}

export const argsGet: Command = {
  name: "args.get",
  does: "Reads the args a story states in its own args object. A computed arg's value is null.",
  params: STORY,
  async run(project, params): Promise<Result> {
    const file = need(params, "file");
    const { source } = await read(project, file);
    const args = storyArgs(source, file, need(params, "export"));
    if (!Array.isArray(args)) return args;

    return { ok: true, changed: [], data: args };
  },
};

export const argsSet: Command = {
  name: "args.set",
  does: "Sets one arg of a story to a literal in its args object, adding the arg when the story lacks it. Refuses a computed arg.",
  params: {
    ...STORY,
    arg: "the arg's name",
    value: "the new value, as JSON: a string, number or boolean",
  },
  async run(project, params): Promise<Result> {
    const file = need(params, "file");
    const story = need(params, "export");
    const arg = need(params, "arg");
    const value = argOf(need(params, "value"));

    return editFile(project, file, (source) => patchArg(source, file, story, arg, value));
  },
};
