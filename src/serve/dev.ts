import type { Project } from "../project/project.ts";
import { BASE } from "../protocol.ts";
import lienzo from "./plugin.ts";

type Vite = typeof import("vite");

// The project's own Vite runs its config, so its plugins meet the version
// they were written for. lienzo's copy serves a project that has none.
async function viteOf(root: string): Promise<Vite> {
  try {
    return (await import(Bun.resolveSync("vite", root))) as Vite;
  } catch {
    return await import("vite");
  }
}

// Starts the project's dev server with lienzo added, without a change to its
// config. `canvas` is the address a person opens.
export async function dev(project: Project, port?: number) {
  const vite = await viteOf(project.root);

  const server = await vite.createServer({
    root: project.root,
    plugins: [lienzo(project)],
    server: port === undefined ? {} : { port },
  });
  await server.listen();

  const site = server.resolvedUrls?.local[0] ?? "";

  return { server, site, canvas: new URL(BASE, site).href };
}
