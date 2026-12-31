import { readdir } from "node:fs/promises";
import path from "node:path";
import { stackNamed } from "../project/detect.ts";
import type { Project } from "../project/project.ts";
import { routerFolders, routesOf } from "../project/routes.ts";
import type { PageData } from "../protocol.ts";
import type { Command } from "./command.ts";

// The files under a folder of the project, relative to the project. None when
// it has no such folder.
async function filesIn(project: Project, folder: string): Promise<string[]> {
  const entries = await readdir(path.join(project.root, folder), {
    recursive: true,
    withFileTypes: true,
  }).catch(() => []);

  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(project.root, path.join(entry.parentPath, entry.name)))
    .map((file) => file.replaceAll(path.sep, "/"));
}

export const pageList: Command = {
  name: "page.list",
  does: "Lists the pages the project's file router serves, with each page's file. A part in brackets, as in /house/[id], is a parameter. A Vite project declares its routes in code, so it lists none.",
  params: {},
  reads: true,

  async run(project) {
    const text = async (file: string) => {
      const found = Bun.file(path.join(project.root, file));
      return (await found.exists()) ? found.text() : undefined;
    };

    const stack = stackNamed(await text("package.json"));
    if (!stack) return { ok: true, changed: [], data: [] };

    const [top, ...routed] = await Promise.all([
      readdir(project.root),
      ...routerFolders(stack).map((folder) => filesIn(project, folder)),
    ]);
    const routes = await routesOf(stack, "", [...top, ...routed.flat()], text);
    const under = (project.base ?? "/").slice(0, -1);
    const data: PageData[] = routes.map((route) => ({ ...route, path: under + route.path }));

    return { ok: true, changed: [], data };
  },
};
