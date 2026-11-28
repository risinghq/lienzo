import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { digest } from "../src/commands/stage.ts";
import { history } from "../src/project/history.ts";
import { loadProject } from "../src/project/project.ts";

const roots: string[] = [];
afterAll(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true });
});

const source = `export const A = () => (
  <div>
    <p id="a">one</p>
    <p id="b">two</p>
  </div>
);
`;

async function projectWith() {
  const root = await mkdtemp(path.join(tmpdir(), "transaction-"));
  roots.push(root);
  await writeFile(path.join(root, "A.tsx"), source);
  const project = await loadProject(root);
  const past = history(project);
  project.record = past.record;

  return { project, past, file: path.join(root, "A.tsx") };
}

const first = "A.tsx:3:5";
const second = "A.tsx:4:5";
const calls = (...texts: string[]) =>
  JSON.stringify(
    texts.map((text, index) => ({
      name: "text.set",
      params: { at: index === 0 ? first : second, text },
    })),
  );

test("a transaction writes every call, and one undo per call steps back over them", async () => {
  const { project, past, file } = await projectWith();

  const result = await run(project, "transaction", { calls: calls("1", "2") });

  expect(result).toEqual({ ok: true, changed: ["A.tsx"] });
  expect(await Bun.file(file).text()).toContain(">1<");
  expect(await Bun.file(file).text()).toContain(">2<");
  await past.undo();
  await past.undo();
  expect(await Bun.file(file).text()).toBe(source);
});

test("a transaction with a refused call writes nothing", async () => {
  const { project, file } = await projectWith();
  const bad = JSON.stringify([
    { name: "text.set", params: { at: first, text: "1" } },
    { name: "text.set", params: { at: "A.tsx:1:1", text: "2" } },
  ]);

  const result = await run(project, "transaction", { calls: bad });

  expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("text.set") });
  expect(await Bun.file(file).text()).toBe(source);
});

test("touches names the files and their digests without writing", async () => {
  const { project, file } = await projectWith();

  const result = await run(project, "touches", { calls: calls("1") });

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const [entry] = result.data as { file: string; before: string; after: string }[];
  expect(entry!.file).toBe("A.tsx");
  expect(entry!.before).toBe(digest(source));
  expect(entry!.after).not.toBe(entry!.before);
  expect(await Bun.file(file).text()).toBe(source);
});
