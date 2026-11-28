// Run by `build` in a project's root, under the preload, for a project with no
// build script: it builds from the project's config, as `vite build` would.

import type * as Vite from "vite";

async function viteOf(root: string): Promise<typeof Vite> {
  try {
    return (await import(Bun.resolveSync("vite", root))) as typeof Vite;
  } catch {
    return await import("vite");
  }
}

const vite = await viteOf(process.cwd());
await vite.build();
