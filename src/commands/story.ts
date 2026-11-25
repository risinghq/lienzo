import type { Result, StoryData } from "../protocol.ts";
import type { Command } from "./command.ts";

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
