// Run by `dev` in a project's root, under the preload, as Vite's own CLI
// would run: Vite serves the pages from the project's config and its
// index.html. The project's own Vite runs its config, so its plugins meet the
// version they were written for. lienzo's copy serves a project that has none.

import type * as Vite from "vite";

async function viteOf(root: string): Promise<typeof Vite> {
  try {
    return (await import(Bun.resolveSync("vite", root))) as typeof Vite;
  } catch {
    return await import("vite");
  }
}

const vite = await viteOf(process.cwd());
const server = await vite.createServer();

await server.listen();
