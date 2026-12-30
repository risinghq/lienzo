import { stat } from "node:fs/promises";
import path from "node:path";
import { locate } from "../project/address.ts";
import { stackNamed } from "../project/detect.ts";
import { declaredAbove, type Project } from "../project/project.ts";
import { extractElement } from "../source/extract.ts";
import { fileOf } from "../source/location.ts";
import { pageFile } from "../source/page.ts";
import { refuse } from "../source/refusal.ts";
import { REACT_FRAMEWORKS, storyFile } from "../source/story-file.ts";
import { AT, need, type Command } from "./command.ts";
import { createFile, editFile, exists, read } from "./file.ts";

async function manifestText(project: Project): Promise<string | undefined> {
  const file = Bun.file(path.join(project.root, "package.json"));

  return (await file.exists()) ? file.text() : undefined;
}

async function folders(project: Project): Promise<Set<string>> {
  const found = new Set<string>();
  for (const folder of ["src/app", "app", "src/pages", "pages"]) {
    const info = await stat(path.join(project.root, folder)).catch(() => undefined);
    if (info?.isDirectory()) found.add(folder);
  }

  return found;
}

export const pageCreate: Command = {
  name: "page.create",
  title: ({ route }) => `Create page ${route}`,
  does: "Creates the page file the project's router serves for a static route, with an empty <main>. Next, Astro, Nuxt and SvelteKit are supported.",
  params: { route: "the route, starting with /, for example /pricing" },

  async run(project, params) {
    const route = need(params, "route");
    const manifest = await manifestText(project);
    const stack = stackNamed(manifest);
    if (!stack) return refuse("package.json names no stack lienzo knows");

    const present = await folders(project);
    const page = pageFile(stack, route, (folder) => present.has(folder));
    if (!page.ok) return page;

    return createFile(project, page.file, page.code);
  },
};

export const storyCreate: Command = {
  name: "story.create",
  title: ({ file }) => `Create a story for ${file}`,
  does: "Creates a Storybook file with a Default story for the component a file exports.",
  params: { file: "the component's file, for example src/Button.tsx" },

  async run(project, params) {
    const { source } = await read(project, need(params, "file"));
    let framework: string | undefined;
    for (const name of REACT_FRAMEWORKS) {
      if (await declaredAbove(project.root, name)) {
        framework = name;
        break;
      }
    }

    const story = storyFile(need(params, "file"), source, framework);
    if (!story.ok) return story;

    return createFile(project, story.file, story.code);
  },
};

export const componentExtract: Command = {
  name: "component.extract",
  title: ({ name }) => `Make component ${name}`,
  does: "Moves an element into a new component file beside its own and puts <Name /> where it stood. The element must hold no {} expressions.",
  params: { at: AT, name: "the component's name, for example PriceCard" },

  async run(project, params) {
    const at = need(params, "at");
    const name = need(params, "name");
    const from = fileOf(at);
    const file = path.join(path.dirname(from), `${name}.tsx`);
    if (await exists(project, file)) return refuse(`${file} exists`);

    let component = "";
    const edited = await editFile(project, from, (source) => {
      const moved = extractElement(from, source, locate(project, at, source), name);
      if (!moved.ok) return moved;

      component = moved.component;
      return { ok: true, code: moved.source };
    });
    if (!edited.ok) return edited;

    const created = await createFile(project, file, component);

    return created.ok ? { ...created, changed: [from, file] } : created;
  },
};
