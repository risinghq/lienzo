import { afterAll, expect, test } from "bun:test";
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { manifestPath } from "../src/capture/manifest.ts";
import { snap } from "../src/capture/snap.ts";
import { loadProject } from "../src/project/project.ts";
import { stateFolder } from "../src/project/state.ts";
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
  const kept = manifestPath(stateFolder(root), snapped.manifest.commit);
  expect(await Bun.file(kept).exists()).toBe(true);
}, 90_000);

test("a page that differs between two loads fails the run and names the frame", async () => {
  const root = await copyOfReact({ ...frames, "src/main.tsx": mainOf("crypto.randomUUID()") });

  expect(await snap(await loadProject(root))).toEqual({
    ok: false,
    reason: "not deterministic: home@600x400",
  });
}, 90_000);

// The button is the tag at line 4, column 10.
const counter = `import { createRoot } from "react-dom/client";
import { useState } from "react";
const Counter = () => { const [n, set] = useState(0);
  return <button onClick={() => set(n + 1)}>{n}</button>; };
createRoot(document.getElementById("root")!).render(<Counter />);`;

const flow = (steps: object[]) =>
  JSON.stringify({ frames: [{ id: "home", path: "/", width: 300, height: 200, steps }] });

test("a frame with steps captures the state they leave, and a stamp that matches nothing fails the run", async () => {
  const click = { do: "click", at: "src/main.tsx:4:10" };
  const pngOf = async (steps: object[]) => {
    const root = await copyOfReact({ "lienzo.json": flow(steps), "src/main.tsx": counter });
    const snapped = await snap(await loadProject(root));
    if (!snapped.ok) throw new Error(snapped.reason);

    return snapped.manifest.frames["home@300x200"]!.png;
  };
  expect(await pngOf([click])).not.toBe(await pngOf([]));

  const root = await copyOfReact({
    "lienzo.json": flow([{ do: "click", at: "src/main.tsx:9:9" }]),
    "src/main.tsx": counter,
  });
  const failed = await snap(await loadProject(root));
  expect(failed).toMatchObject({ ok: false });
  expect(JSON.stringify(failed)).toContain("matches 0 elements");
}, 120_000);

// Three buttons share the stamp at line 4, column 10.
const list = `import { createRoot } from "react-dom/client";
import { useState } from "react";
const Item = () => { const [n, set] = useState(0);
  return <button onClick={() => set(n + 1)}>{n}</button>; };
createRoot(document.getElementById("root")!).render(<><Item /><Item /><Item /></>);`;

test("nth picks one of the elements a stamp names, and a stamp that names several needs it", async () => {
  const at = "src/main.tsx:4:10";
  const run = async (steps: object[]) => {
    const root = await copyOfReact({ "lienzo.json": flow(steps), "src/main.tsx": list });
    return snap(await loadProject(root));
  };

  expect(JSON.stringify(await run([{ do: "click", at }]))).toContain("matches 3 elements");
  expect(JSON.stringify(await run([{ do: "click", at, nth: 3 }]))).toContain(
    "has no element 3 of 3",
  );

  const second = await run([{ do: "click", at, nth: 1 }]);
  const third = await run([{ do: "click", at, nth: 2 }]);
  if (!second.ok || !third.ok) throw new Error("a click on one of three buttons must capture");
  expect(second.manifest.frames["home@300x200"]!.png).not.toBe(
    third.manifest.frames["home@300x200"]!.png,
  );
}, 180_000);
