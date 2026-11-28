import { afterAll, expect, test } from "bun:test";
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { manifestPath } from "../src/capture/manifest.ts";
import { snap } from "../src/capture/snap.ts";
import { loadProject } from "../src/project/project.ts";
import { repo } from "./canvas.ts";

const copies: string[] = [];

async function copyOfReact(files: Record<string, string>): Promise<string> {
  const root = path.join(repo, ".tmp", `snap-${process.pid}-${copies.length}`);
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

const frames = {
  "lienzo.json": JSON.stringify({ frames: [{ id: "home", path: "/", width: 600, height: 400 }] }),
};

// A page that draws what changes from one load to the next.
const mainOf = (shown: string) =>
  `import { createRoot } from "react-dom/client";
createRoot(document.getElementById("root")!).render(<p>{${shown}}</p>);`;

test("a page whose clock and random numbers are fixed captures the same twice, and names its source", async () => {
  const root = await copyOfReact({
    ...frames,
    "src/main.tsx": mainOf("String(Date.now()) + Math.random()"),
  });

  const snapped = await snap(await loadProject(root));

  expect(snapped).toMatchObject({ ok: true });
  if (!snapped.ok) return;
  expect(Object.keys(snapped.manifest.frames)).toEqual(["home@600x400"]);
  expect(snapped.manifest.frames["home@600x400"]!.png).toMatch(/^[0-9a-f]{64}$/);
  expect(await Bun.file(manifestPath(root, snapped.manifest.commit)).exists()).toBe(true);
}, 90_000);

test("a page that differs between two loads fails the run and names the frame", async () => {
  const root = await copyOfReact({ ...frames, "src/main.tsx": mainOf("performance.now()") });

  expect(await snap(await loadProject(root))).toEqual({
    ok: false,
    reason: "not deterministic: home@600x400",
  });
}, 90_000);
