import { afterAll, expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { history } from "../src/project/history.ts";
import type { Project } from "../src/project/project.ts";
import { loadConfig } from "../src/project/settings.ts";

const roots: string[] = [];

// A project, with the lienzo.json its repository commits when one is given.
async function folder(committed?: unknown) {
  const root = await mkdtemp(path.join(tmpdir(), "lienzo-frame-"));
  roots.push(root);
  if (committed !== undefined)
    await writeFile(path.join(root, "lienzo.json"), JSON.stringify(committed));
  const project: Project = { root, name: "site", classAttribute: "className", tailwind: false };
  const past = history(project);

  return { root, past, project: { ...project, record: past.record, session: past.session } };
}

afterAll(() => Promise.all(roots.map((root) => Bun.$`rm -rf ${root}`.quiet())));

const steps = JSON.stringify([
  { do: "click", at: "src/Nav.tsx:4:7" },
  { do: "fill", at: "src/Form.tsx:9:5", value: "ana", nth: 1 },
]);

const idsOf = async (root: string) => (await loadConfig(root)).frames.map((frame) => frame.id);

test("a frame of a project without a lienzo.json is kept outside the repository, and removed again", async () => {
  const { root, project } = await folder();

  const added = await run(project, "frame.add", { id: "menu", path: "/", steps });
  expect(added).toEqual({ ok: true, changed: [] });
  expect(await readdir(root)).toEqual([]);
  expect((await loadConfig(root)).frames).toEqual([
    { id: "home", path: "/", width: 1280, height: 800, steps: [] },
    { id: "menu", path: "/", width: 1280, height: 800, steps: JSON.parse(steps) },
  ]);

  const removed = await run(project, "frame.remove", { id: "menu" });
  expect(removed).toEqual({ ok: true, changed: [] });
  expect(await idsOf(root)).toEqual(["home"]);
  expect(await run(project, "frame.remove", { id: "menu" })).toEqual({
    ok: false,
    reason: 'the project has no frame "menu"',
  });
});

test("frame.add keeps the frames and fields a file has, and the implicit home frame when it lists none", async () => {
  const listed = await folder({ dev: "start", frames: [{ id: "home", path: "/", width: 400 }] });
  const added = await run(listed.project, "frame.add", {
    id: "b",
    path: "/b",
    steps: "[]",
    height: "600",
  });
  expect(added).toMatchObject({ ok: true, changed: ["lienzo.json"] });
  const after = await loadConfig(listed.root);
  expect(after.dev).toBe("start");
  expect(after.frames.map((frame) => [frame.id, frame.width, frame.height])).toEqual([
    ["home", 400, 800],
    ["b", 1280, 600],
  ]);

  const bare = await folder({ dev: "start" });
  await run(bare.project, "frame.add", { id: "b", path: "/b", steps: "[]" });
  expect(await idsOf(bare.root)).toEqual(["home", "b"]);
});

test("frame.add refuses what lienzo.json would not load, and writes nothing", async () => {
  const { root, project } = await folder({ frames: [{ id: "home", path: "/" }] });
  const before = await readFile(path.join(root, "lienzo.json"), "utf8");

  const cases: [string, Record<string, string>, RegExp][] = [
    ["a taken id", { id: "home", path: "/x", steps: "[]" }, /already has a frame "home"/],
    ["a path without a slash", { id: "x", path: "x", steps: "[]" }, /frames\.1\.path/],
    ["steps that are not JSON", { id: "x", path: "/", steps: "[" }, /steps is not JSON/],
    [
      "a step that is not one",
      { id: "x", path: "/", steps: '[{"do":"drag","at":"a"}]' },
      /frames\.1\.steps/,
    ],
  ];

  for (const [name, params, reason] of cases) {
    const result = await run(project, "frame.add", params);
    expect(result.ok, name).toBe(false);
    expect((result as { reason: string }).reason, name).toMatch(reason);
    expect(await readFile(path.join(root, "lienzo.json"), "utf8"), name).toBe(before);
  }
});

test("undoing frame.add restores the file the repository commits", async () => {
  const { root, project, past } = await folder({ frames: [{ id: "home", path: "/" }] });
  const before = await readFile(path.join(root, "lienzo.json"), "utf8");

  await run(project, "frame.add", { id: "b", path: "/b", steps: "[]" });
  expect(await readFile(path.join(root, "lienzo.json"), "utf8")).not.toBe(before);
  await past.undo();
  expect(await readFile(path.join(root, "lienzo.json"), "utf8")).toBe(before);
});
