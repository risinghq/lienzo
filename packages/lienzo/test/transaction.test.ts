import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { digest } from "../src/commands/stage.ts";
import { idOf } from "../src/project/address.ts";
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

// Two calls in A.tsx and one in B.tsx.
async function editBoth() {
  const { project, past, file } = await projectWith();
  const other = path.join(project.root, "B.tsx");
  await writeFile(other, source);
  const both = JSON.stringify([
    ...JSON.parse(calls("1", "2")),
    { name: "text.set", params: { at: "B.tsx:3:5", text: "3" } },
  ]);
  const result = await run(project, "transaction", { calls: both });
  const texts = () => Promise.all([file, other].map((name) => Bun.file(name).text()));

  return { past, file, result, texts };
}

test("a transaction is one step of undo and redo over all its files", async () => {
  const { past, result, texts } = await editBoth();
  const changed = ["A.tsx", "B.tsx"];
  const edited = [source.replace("one", "1").replace("two", "2"), source.replace("one", "3")];

  expect(result).toEqual({ ok: true, changed });
  expect(await texts()).toEqual(edited);
  expect(await past.undo()).toMatchObject({ ok: true, changed });
  expect(await texts()).toEqual([source, source]);
  expect(await past.undo()).toMatchObject({ ok: false });
  expect(await past.redo()).toMatchObject({ ok: true, changed });
  expect(await texts()).toEqual(edited);
});

test("an id names its element after an earlier call moved it, and after undo", async () => {
  const { project, past, file } = await projectWith();
  const id = idOf(project, second, source);
  const placeOf = async () => {
    const answer = await run(project, "element.where", { at: id });

    return answer.ok && answer.data;
  };

  const result = await run(project, "transaction", {
    calls: JSON.stringify([
      { name: "element.remove", params: { at: first } },
      { name: "text.set", params: { at: id, text: "2" } },
    ]),
  });

  expect(result).toMatchObject({ ok: true });
  expect(await Bun.file(file).text()).toBe(
    source.replace(`    <p id="a">one</p>\n`, "").replace("two", "2"),
  );
  expect(await placeOf()).toEqual({ place: first });
  await past.undo();
  expect(await placeOf()).toEqual({ place: second });
});

test("a call names the element that an earlier one made", async () => {
  const { project, file } = await projectWith();
  const copyAnd = (at: string) =>
    run(project, "transaction", {
      calls: JSON.stringify([
        { name: "element.duplicate", params: { at: first } },
        { name: "text.set", params: { at, text: "copy" } },
      ]),
    });

  expect(await copyAnd("$2")).toMatchObject({
    ok: false,
    reason: expect.stringContaining("$2 names no earlier call"),
  });
  expect(await Bun.file(file).text()).toBe(source);

  const result = await copyAnd("$1");
  const line = `    <p id="a">one</p>\n`;
  const copied = source.replace(line, line + line.replace("one", "copy"));
  expect(await Bun.file(file).text()).toBe(copied);
  expect(result).toMatchObject({ ok: true, data: { at: second } });
});

test("undo of a transaction writes no file when one of them changed since", async () => {
  const { past, file, texts } = await editBoth();
  const other = path.join(path.dirname(file), "B.tsx");
  await writeFile(other, "changed elsewhere");
  const before = await texts();

  expect(await past.undo()).toMatchObject({ ok: false });
  expect(await texts()).toEqual(before);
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
