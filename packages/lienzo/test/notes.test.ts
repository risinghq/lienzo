import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { history } from "../src/project/history.ts";
import { loadProject, type Actor, type Project } from "../src/project/project.ts";
import type { NoteData, TakenData } from "../src/protocol.ts";
import { keepFile } from "../src/serve/files.ts";
import { keepImage } from "../src/serve/images.ts";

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

const add = (params: Record<string, string>) =>
  call("note.add", { elements: `[{"at":"A.tsx:4:5"}]`, text: "a table", ...params });

test("a taken note says how to write what it asks for, versions included", async () => {
  await add({ place: "after", versions: "3" });
  await add({ versions: "1" });
  await add({ place: "inside", versions: "1" });

  const take = async (id: string) =>
    (await call("note.take", { id }, "agent")) as Record<string, unknown>;
  expect((await take("1")).how).toBeNull();
  expect(await take("2")).toMatchObject({
    place: "after",
    versions: 3,
    how: expect.stringMatching(/^Write 3 versions of something new right after .*"note-2"/),
  });
  expect((await take("3")).how).toMatch(/^Write 1 version of the element .*"note-3"/);
  const once = await take("4");
  expect(once.versions).toBeUndefined();
  expect(once.how).toMatch(/^Write something new as the last child of the element/);
});

const page = { page: "/", width: "390", height: "844" };
const area = `{"x":4,"y":8.4,"width":100,"height":50}`;

test("a taken note on an area says where the area is", async () => {
  await add({ ...page, area });

  expect(await call("note.take", { id: "2" }, "agent")).toMatchObject({
    area: { x: 4, y: 8, width: 100, height: 50 },
    how: expect.stringMatching(
      /100 by 50 px.* 4 px from the left and 8 px from the top.*A\.tsx:4:5/,
    ),
  });
});

test.each([
  ["an area with no page", { area }],
  ["an area with no width", { ...page, area: `{"x":4,"y":8,"height":50}` }],
  ["an area with versions", { ...page, area, versions: "2" }],
  ["a place it does not know", { place: "over" }],
  ["more than three versions", { versions: "4" }],
  [
    "versions of two elements",
    { elements: `[{"at":"A.tsx:3:5"},{"at":"A.tsx:4:5"}]`, versions: "2" },
  ],
])("note.add refuses %s", async (_, params: Record<string, string>) => {
  await expect(add(params)).rejects.toThrow();
});

const inRoot = (name: string) => path.join(project.root, name);
const textIn = (name: string) => readFile(inRoot(name), "utf8").catch(() => null);

test("a taken note carries what surrounds its element", async () => {
  const card = `import styles from "./card.module.css";
export const Card = () => (
  <main className={styles.page}>
    <a className={styles.link}>go</a>
  </main>
);
`;
  const css = `.unrelated { color: red; }

.page { display: flex; }

h1 { margin: 0; }

.link { color: var(--ink); }

@media (width < 40rem) {
  .link { display: block; }
}
`;
  await writeFile(inRoot("Card.tsx"), card);
  await writeFile(inRoot("Foot.tsx"), card.replace("Card", "Foot"));
  await writeFile(inRoot("card.module.css"), css);
  await writeFile(inRoot("other.module.css"), ".link { color: blue; }\n");
  await writeFile(inRoot("tokens.css"), ":root { --gap: 4px; --ink: #111; }\n");
  await add({ elements: `[{"at":"Card.tsx:4:5"}]` });

  const file = "card.module.css";
  const { nearby } = (await call("note.take", { id: "2" }, "agent")) as TakenData;
  expect(nearby).toEqual({
    source: [{ file: "Card.tsx", line: 1, text: card.trimEnd() }],
    rules: [
      { file, line: 3, text: ".page { display: flex; }" },
      { file, line: 7, text: ".link { color: var(--ink); }" },
      { file, line: 10, text: "  .link { display: block; }", condition: "@media (width < 40rem)" },
    ],
    uses: ["Foot.tsx:4: <a className={styles.link}>go</a>"],
    tokens: { "--ink": "#111", "--gap": "4px" },
  });
  expect(Object.keys(nearby.tokens)).toEqual(["--ink", "--gap"]);
});

test("the rules of what is beside an element come before those of what is far around it", async () => {
  const bar = `import styles from "./bar.module.css";
export const Bar = () => (
  <main className={styles.page}>
    <nav className={styles.row}>
      <hr className={styles.line} />
      <a className={styles.link}>go</a>
    </nav>
  </main>
);
`;
  // Only one of the two fits.
  const long = (name: string) => `.${name} {\n${"  color: red;\n".repeat(140)}}`;
  await writeFile(inRoot("Bar.tsx"), bar);
  await writeFile(inRoot("bar.module.css"), [long("page"), long("line")].join("\n\n"));
  await add({ elements: `[{"at":"Bar.tsx:6:7"}]` });

  const { nearby } = (await call("note.take", { id: "2" }, "agent")) as TakenData;
  expect(nearby.rules.map(({ text }) => text)).toEqual([long("line")]);
});

// A site in a monorepo, whose ignore rules are in the folder above it.
async function inRepository() {
  const site = path.join(project.root, "sites", "a");
  await mkdir(site, { recursive: true });
  await writeFile(inRoot(".gitignore"), "cache\n");
  await writeFile(path.join(site, "A.tsx"), source);
  await writeFile(path.join(site, "old.css"), "a{}\r\n");
  await Bun.$`git init -q && git add -A`.cwd(project.root);
  project = await loadProject(site);
  await call("note.add", { elements: `[{"at":"A.tsx:4:5"}]`, text: "one" });
  await call("note.add", { elements: `[{"at":"A.tsx:3:5"}]`, text: "two" });
}

test("undo takes back the work of one note, and leaves what changed since", async () => {
  await inRepository();
  const index = await Bun.$`git ls-files --stage`.cwd(project.root).text();
  await call("note.take", { id: "1" }, "agent");
  await call("note.take", { id: "2" }, "agent");

  await writeFile(inRoot("A.tsx"), source.replace("two", "TWO"));
  await writeFile(inRoot("new file.css"), "b{}");
  await writeFile(inRoot("cache"), "x");
  await rm(inRoot("old.css"));
  await call("note.resolve", { id: "1" }, "agent");
  await writeFile(inRoot("second.css"), "c{}");
  expect(await call("note.resolve", { id: "2" }, "agent")).toMatchObject({
    changed: { files: ["second.css"], undone: false },
  });

  await call("note.undo", { id: "1" });
  expect(await textIn("A.tsx")).toBe(source);
  expect(await textIn("old.css")).toBe("a{}\r\n");
  expect(await textIn("new file.css")).toBeNull();
  expect([await textIn("second.css"), await textIn("cache")]).toEqual(["c{}", "x"]);
  expect(await run(project, "note.undo", { id: "1" })).toMatchObject({ ok: false });

  await call("note.redo", { id: "1" });
  expect(await textIn("A.tsx")).toContain("TWO");
  expect(await textIn("old.css")).toBeNull();

  await writeFile(inRoot("A.tsx"), "mine");
  expect(await call("note.undo", { id: "1" })).toMatchObject({ left: ["A.tsx"] });
  expect([await textIn("A.tsx"), await textIn("old.css")]).toEqual(["mine", "a{}\r\n"]);
  expect(await Bun.$`git ls-files --stage`.cwd(project.root).text()).toBe(index);
});

test("undo of a note keeps a person's edits and their undo", async () => {
  await inRepository();
  const past = history(project);
  const by = (who: Actor): Project => ({
    ...project,
    by: who,
    session: past.session,
    record: (changes, moved) => past.record(changes, moved, who),
  });
  const set = (who: Actor, at: string, text: string) => run(by(who), "text.set", { at, text });

  expect(await set("human", "A.tsx:3:5", "mine")).toMatchObject({ ok: true });
  await run(by("agent"), "note.take", { id: "1" });
  expect(await set("agent", "A.tsx:4:5", "theirs")).toMatchObject({ ok: true });
  await run(by("agent"), "note.resolve", { id: "1" });

  expect(await run(by("human"), "note.undo", { id: "1" })).toMatchObject({ ok: true });
  expect(await textIn("A.tsx")).toBe(source.replace("one", "mine"));
  const mine = { file: "A.tsx", before: source, after: (await textIn("A.tsx"))! };
  expect(past.session.ledger.leads(mine)).toBe(true);
  expect(await past.undo()).toMatchObject({ ok: true });
  expect(await textIn("A.tsx")).toBe(source);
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

// A PDF whose bytes are not UTF-8, so a copy made as text would not match.
const PDF = Buffer.from("%PDF-1.4\n\xff\xfe\x00\x80", "latin1");

async function withFiles() {
  await inRepository();
  const pdf = (await keepFile(project, "La carta.pdf", PDF))!;
  const photo = (await keepImage(project, Buffer.from("\xff\xd8\xff\x00", "latin1")))!;
  const names = { files: JSON.stringify([pdf]), images: JSON.stringify([photo]) };
  await call("note.reply", { id: "1", text: "link this", ...names });
  const past = history(project);
  project = { ...project, session: past.session, record: past.record };

  return { pdf, photo, past };
}

test("a file of a note is copied into the project byte for byte, with undo and redo", async () => {
  const { pdf, photo, past } = await withFiles();
  const bytes = () => readFile(inRoot("public/menu.pdf")).catch(() => null);

  expect(await run(project, "note.copy", { id: "1", name: pdf, file: "public/menu.pdf" })).toEqual({
    ok: true,
    changed: ["public/menu.pdf"],
  });
  expect(await bytes()).toEqual(PDF);
  expect(await past.undo()).toMatchObject({ ok: true });
  expect(await bytes()).toBeNull();
  expect(await past.redo()).toMatchObject({ ok: true });
  expect(await bytes()).toEqual(PDF);

  await call("note.copy", { id: "1", name: photo, file: "./public/dish.jpeg" });
  expect((await readFile(inRoot("public/dish.jpeg"))).length).toBe(4);
});

test("a copy is refused when the note lacks the file or the path cannot take it", async () => {
  const { pdf, photo } = await withFiles();
  await writeFile(inRoot("taken.pdf"), "mine");

  const refusals = [
    [{ id: "2" }, `note 2 has no image or file "${pdf}"`],
    [{ name: "../../notes.json" }, `note 1 has no image or file "../../notes.json"`],
    [{ file: "../menu.pdf" }, "../menu.pdf is not a path for a file of the project"],
    [{ file: ".git/menu.pdf" }, ".git/menu.pdf is not a path for a file of the project"],
    [{ file: "menu.html" }, "menu.html must end in .pdf, as La-carta.pdf does"],
    [{ name: photo }, `menu.pdf must end in .jpg, as ${photo} does`],
    [{ file: "taken.pdf" }, "taken.pdf exists"],
  ] as const;
  for (const [wrong, reason] of refusals) {
    const params = { id: "1", name: pdf, file: "menu.pdf", ...wrong };
    expect(await run(project, "note.copy", params)).toEqual({ ok: false, reason });
  }

  const guest = { ...project, guest: true };
  expect(await run(guest, "note.copy", { id: "1", name: pdf, file: "menu.pdf" })).toEqual({
    ok: false,
    reason: "a guest cannot copy files into the project",
  });
  expect(await textIn("menu.pdf")).toBeNull();
  expect(await textIn("taken.pdf")).toBe("mine");
});
