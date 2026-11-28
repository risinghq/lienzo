import { afterAll, expect, test } from "bun:test";
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { loadProject } from "../src/project/project.ts";
import { build } from "../src/serve/build.ts";
import { repo } from "./canvas.ts";

const copies: string[] = [];

async function copyOfReact(files: Record<string, string> = {}): Promise<string> {
  const root = path.join(repo, ".tmp", `build-${process.pid}-${copies.length}`);
  await mkdir(root, { recursive: true });
  await cp(path.join(repo, "fixture", "react"), root, { recursive: true });
  for (const [name, content] of Object.entries(files))
    await Bun.write(path.join(root, name), content);
  copies.push(root);

  return root;
}

afterAll(async () => {
  for (const root of copies) await rm(root, { recursive: true, force: true });
});

async function built(root: string): Promise<string> {
  const assets = path.join(root, "dist", "assets");
  const scripts = (await readdir(assets)).filter((name) => name.endsWith(".js"));

  return (await Promise.all(scripts.map((name) => Bun.file(path.join(assets, name)).text()))).join(
    "\n",
  );
}

test.each([
  { name: "a project with no build script", files: {} },
  {
    name: "a project whose build script runs Vite",
    files: { "package.json": JSON.stringify({ scripts: { build: "vite build" } }) },
  },
])(
  "$name ships its elements stamped with their source",
  async ({ files }) => {
    const root = await copyOfReact(files);

    expect(await build(await loadProject(root))).toBe(0);

    expect(await built(root)).toMatch(/data-lz":\s*[`"']src\/App\.tsx:\d+:\d+[`"']/);
  },
  60_000,
);
