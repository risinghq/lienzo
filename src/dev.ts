import path from "node:path";
import { BASE } from "./protocol.ts";
import type { Project } from "./project.ts";
import lienzo from "./vite.ts";

// The project's own Vite runs its config, so its plugins meet the version
// they were written for. lienzo's copy serves a project that has none.
async function viteOf(root: string): Promise<typeof import("vite")> {
  try {
    return (await import(Bun.resolveSync("vite", root))) as typeof import("vite");
  } catch {
    return await import("vite");
  }
}

// Starts the project's dev server with lienzo added, without a change to its
// config. Returns the address of the canvas.
export async function dev(project: Project, port?: number) {
  const vite = await viteOf(project.root);
  const server = await vite.createServer({
    root: project.root,
    plugins: [lienzo(project)],
    server: port === undefined ? {} : { port },
  });
  await server.listen();
  const address = server.resolvedUrls?.local[0] ?? "";
  return {
    server,
    canvas: new URL(BASE, address).href,
    site: address,
    root: path.resolve(project.root),
  };
}
