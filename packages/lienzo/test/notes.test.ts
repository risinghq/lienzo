import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";
import type { NoteData } from "../src/protocol.ts";

const folder = await mkdtemp(path.join(tmpdir(), "notes-"));
const home = process.env.XDG_STATE_HOME;
process.env.XDG_STATE_HOME = path.join(folder, "state");
afterAll(async () => {
  if (home === undefined) delete process.env.XDG_STATE_HOME;
  else process.env.XDG_STATE_HOME = home;
  await rm(folder, { recursive: true, force: true });
});

const source = `export const A = () => (
  <div>
    <p>one</p>
    <p>two</p>
  </div>
);
`;

let project: Project;
let file: string;
beforeEach(async () => {
  const root = await mkdtemp(path.join(folder, "project-"));
  file = path.join(root, "A.tsx");
  await writeFile(file, source);
  project = await loadProject(root);
  await call("note.add", { elements: `[{"at":"A.tsx:4:5"}]`, text: "make it louder" });
});

async function call(name: string, params: Record<string, string> = {}, by?: "agent") {
  const result = await run(by ? { ...project, by } : project, name, params);
  if (!result.ok) throw new Error(result.reason);

  return result.data;
}

const listed = async () => (await call("note.list")) as NoteData[];
const elements = async () => (await listed())[0]?.elements;

test("a note follows its element through edits made outside lienzo", async () => {
  const moved = source
    .replace("export", `import { b } from "./b";\n\nexport`)
    .replace("<p>one</p>", "<p>one</p>\n    <hr />")
    .replace("<p>two</p>", `<p className="loud">two!</p>`);
  await writeFile(file, moved);
  expect(await elements()).toEqual([{ at: "A.tsx:7:5", index: 0 }]);

  await writeFile(file, moved.replace(/ *<p className.*\n/, ""));
  expect(await elements()).toEqual([{ at: "A.tsx:7:5", index: 0, lost: true }]);

  await writeFile(file, moved);
  expect(await elements()).toEqual([{ at: "A.tsx:7:5", index: 0 }]);
});

test("one agent takes a note, and a person's reply opens it again", async () => {
  const taken = await call("note.take", { id: "1" }, "agent");
  expect(taken).toMatchObject({ state: "taken", details: [{ at: "A.tsx:4:5" }] });
  expect(await run(project, "note.take", { id: "1" })).toMatchObject({ ok: false });

  await call("note.reply", { id: "1", text: "how loud?" }, "agent");
  expect((await listed())[0]?.state).toBe("taken");
  await call("note.reply", { id: "1", text: "very" });
  expect((await listed())[0]?.state).toBe("open");

  await call("note.resolve", { id: "1", text: "made it bold" }, "agent");
  expect(await listed()).toEqual([]);
  const [note] = (await call("note.list", { resolved: "true" })) as NoteData[];
  expect(note?.thread.map(({ by, text }) => [by, text])).toEqual([
    ["human", "make it louder"],
    ["agent", "how loud?"],
    ["human", "very"],
    ["agent", "made it bold"],
  ]);
});
