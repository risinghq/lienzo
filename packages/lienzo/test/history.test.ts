import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run, titleOf } from "../src/commands/registry.ts";
import { history } from "../src/project/history.ts";
import { logFile } from "../src/project/log-file.ts";
import { loadProject, type Project } from "../src/project/project.ts";
import type { Result, SinceChanges, StepChanges, StepData } from "../src/protocol.ts";

const A = '<a className="a">one</a>;\n';
const B = '<b className="b">two</b>;\n';

let root: string;

const inRoot = (file: string) => path.join(root, file);
const textOf = (file: string) => readFile(inRoot(file), "utf8").catch(() => null);

// A dev server that starts on the project, with all that is kept of it.
async function started() {
  const past = history(await loadProject(root), logFile(root));

  async function call(name: string, params: Record<string, string> = {}, agent?: string) {
    const by = agent === undefined ? ("human" as const) : ("agent" as const);
    const project: Project = {
      ...(await loadProject(root)),
      session: past.session,
      by,
      agent,
      record: (changes) => past.record(changes, by, { title: titleOf(name, params), agent }),
    };

    return run(project, name, params);
  }

  const list = async () => dataOf<StepData[]>(await call("history.list"));

  return { ...past, call, list };
}

function dataOf<T>(result: Result): T {
  if (!result.ok) throw new Error(result.reason);

  return result.data as T;
}

const addClass = (file: string, name: string) => ({ at: `${file}:1:1`, class: name });

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "lienzo-history-"));
  await Promise.all([writeFile(inRoot("A.tsx"), A), writeFile(inRoot("B.tsx"), B)]);
});

afterEach(() => rm(root, { recursive: true, force: true }));

test("undo, redo and the list of steps go on after a restart", async () => {
  const first = await started();
  await first.call("class.set", addClass("A.tsx", "p-4"));
  await first.call("class.set", addClass("B.tsx", "m-2"), "Claude");
  first.recordCanvas("tab", "before", "after");
  expect(await first.undo("another tab")).toMatchObject({ ok: true, changed: ["B.tsx"] });

  const second = await started();
  expect(await second.list()).toMatchObject([
    { title: "Set class m-2", by: "agent", agent: "Claude", files: ["B.tsx"], undone: true },
    { title: "Set class p-4", by: "human", files: ["A.tsx"], undone: false },
  ]);
  expect(await second.undo("tab")).toMatchObject({
    data: { canvasState: "before", canvasFrom: "after" },
  });
  expect(await second.redo("another tab")).toMatchObject({ ok: true, changed: ["B.tsx"] });
  expect(await textOf("B.tsx")).toContain("m-2");

  const third = await started();
  await third.undo();
  await third.undo();
  expect([await textOf("A.tsx"), await textOf("B.tsx")]).toEqual([A, B]);
});

test("a step shows its diff, and none for a file that is not text", async () => {
  const past = await started();
  await past.call("class.set", addClass("A.tsx", "p-4"));
  past.record([{ file: "menu.pdf", after: "\xff\xfe", bytes: true }]);

  const [pdf, edit] = await past.list();
  const show = async ({ id }: StepData) =>
    dataOf<StepChanges>(await past.call("history.show", { step: String(id) })).changes;
  expect(await show(pdf!)).toEqual([{ file: "menu.pdf", diff: null }]);
  const [change] = await show(edit!);
  expect(change!.diff).toContain('-<a className="a">one</a>;\n+<a className="a p-4">one</a>;');

  expect(await past.call("history.show", { step: "99" })).toMatchObject({ ok: false });
});

test("a return puts back what later steps did, however they were made, and is a step", async () => {
  const past = await started();
  await past.call("class.set", addClass("A.tsx", "p-4"));
  const [kept] = await past.list();
  const wanted = await textOf("A.tsx");

  await past.call("class.set", addClass("A.tsx", "m-2"));
  await past.call("class.set", addClass("B.tsx", "m-2"));
  await past.undo();
  const picture = Uint8Array.of(0xff, 0, 0xfe);
  await Bun.write(inRoot("new.png"), picture);
  past.session.worked([{ file: "new.png", after: picture }], Date.now, { title: "Add a logo" });
  // Undo refuses a file changed by hand. A return does not.
  await writeFile(inRoot("A.tsx"), `${await textOf("A.tsx")}// mine\n`);
  await writeFile(inRoot("other.txt"), "nobody's");

  const step = String(kept!.id);
  const back = await past.call("history.return", { step });
  expect(back).toMatchObject({ ok: true, changed: expect.arrayContaining(["A.tsx", "new.png"]) });
  expect([await textOf("A.tsx"), await textOf("B.tsx")]).toEqual([wanted, B]);
  expect([await textOf("new.png"), await textOf("other.txt")]).toEqual([null, "nobody's"]);
  expect((await past.list())[0]).toMatchObject({ title: "Return: Set class p-4" });

  // After a restart, undo brings all of it back, bytes and the hand edit too.
  const later = await started();
  expect(await later.undo()).toMatchObject({ ok: true });
  expect(await textOf("A.tsx")).toContain("// mine");
  expect(await Bun.file(inRoot("new.png")).bytes()).toEqual(picture);

  await later.call("history.return", { step: "0" });
  expect([await textOf("A.tsx"), await textOf("B.tsx")]).toEqual([A, B]);
});

test("a named point keeps its name after a restart, and compares with now", async () => {
  const first = await started();
  await first.call("class.set", addClass("A.tsx", "p-4"));
  const [{ id }] = (await first.list()) as [StepData];
  const step = String(id);
  await first.call("history.name", { step, name: "  Before the\n header " });
  await first.call("class.set", addClass("B.tsx", "m-2"));
  await writeFile(inRoot("B.tsx"), "by hand;\n");

  const second = await started();
  expect((await second.list()).map(({ name }) => name)).toEqual([undefined, "Before the header"]);

  const compare = await second.call("history.compare", { step });
  const [change, ...others] = dataOf<SinceChanges>(compare).changes;
  expect(others).toEqual([]);
  expect(change!.file).toBe("B.tsx");
  expect(change!.diff).toContain(`-${B}+by hand;`);

  // A name is no step, so undo passes it by.
  await second.call("history.name", { step, name: "" });
  expect((await second.list()).map(({ name }) => name)).toEqual([undefined, undefined]);
  expect(await second.call("history.name", { step: "99", name: "None" })).toMatchObject({
    ok: false,
  });
  await second.call("history.return", { step });
  expect(await second.undo()).toMatchObject({ ok: true, changed: ["B.tsx"] });
});

test("a list of calls is one step, named after what it did", async () => {
  const past = await started();
  const calls = JSON.stringify([
    { name: "class.set", params: addClass("A.tsx", "p-4") },
    { name: "class.set", params: addClass("B.tsx", "p-4") },
    { name: "text.set", params: { at: "A.tsx:1:1", text: "three" } },
  ]);
  expect(await past.call("transaction", { calls })).toMatchObject({ ok: true });

  expect(await past.list()).toMatchObject([
    { title: "Set class p-4 and 1 more", files: ["A.tsx", "B.tsx"] },
  ]);
});
