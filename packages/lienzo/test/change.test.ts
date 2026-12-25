import { afterAll, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { changeCommit, changeList, changePropose } from "../src/commands/change.ts";
import { copyIn, editFile } from "../src/commands/file.ts";
import { run } from "../src/commands/registry.ts";
import { history } from "../src/project/history.ts";
import type { Project } from "../src/project/project.ts";
import type { ChangeData } from "../src/protocol.ts";

function git(cwd: string, ...args: string[]): string {
  const run = Bun.spawnSync(["git", ...args], { cwd });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());

  return run.stdout.toString();
}

// A repository whose app is one folder of it, as in a monorepo, with
// lienzo's dev server session over that folder.
async function repository() {
  const top = await mkdtemp(path.join(tmpdir(), "lienzo-change-"));
  const root = path.join(top, "apps", "site");
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, "A.tsx"), `<p className="a">A</p>\n`);
  await writeFile(path.join(root, "B.tsx"), `<p className="b">B</p>\n`);
  await writeFile(path.join(top, "notes.md"), "notes\n");

  git(top, "init", "--quiet", "--initial-branch", "main");
  git(top, "config", "user.name", "lienzo test");
  git(top, "config", "user.email", "test@example.com");
  git(top, "config", "commit.gpgsign", "false");
  git(top, "add", ".");
  git(top, "commit", "--quiet", "-m", "start");

  const project: Project = { root, name: "site", classAttribute: "className", tailwind: false };
  const past = history(project);
  const session = { ...project, record: past.record, session: past.session };
  const swap = (file: string, from: string, to: string) =>
    editFile(session, file, (source) => ({ ok: true, code: source.replace(from, to) }));

  return { top, root, past, session, swap };
}

test("a commit takes only the files lienzo changed, and leaves the rest alone", async () => {
  const { top, session, swap } = await repository();
  await swap("A.tsx", `"a"`, `"a p-4"`);
  await writeFile(path.join(top, "notes.md"), "staged by hand\n");
  git(top, "add", "notes.md");

  const listed = await changeList.run(session, {});
  expect(listed).toMatchObject({ ok: true, data: [{ file: "A.tsx", foreign: null }] });
  if (listed.ok)
    expect((listed.data as { diff: string }[])[0]!.diff).toContain(`+<p className="a p-4">`);

  const made = await changeCommit.run(session, { message: "site: pad A" });
  expect(made).toMatchObject({ ok: true, data: { files: ["A.tsx"] } });
  expect(git(top, "show", "--name-only", "--format=%s", "HEAD").trim()).toBe(
    "site: pad A\n\napps/site/A.tsx",
  );
  expect(git(top, "status", "--porcelain")).toBe("M  notes.md\n");
  expect(await changeList.run(session, {})).toMatchObject({ ok: true, data: [] });
});

test("a list of calls does not commit", async () => {
  const { top, session, swap } = await repository();
  await swap("A.tsx", `"a"`, `"a p-4"`);
  const head = git(top, "rev-parse", "HEAD");
  const calls = JSON.stringify([{ name: "change.commit", params: { message: "unasked" } }]);

  for (const name of ["transaction", "touches"]) {
    expect(await run(session, name, { calls })).toMatchObject({
      ok: false,
      reason: expect.stringContaining("change.commit"),
    });
  }
  expect(git(top, "rev-parse", "HEAD")).toBe(head);
});

test("a commit waits while a file holds versions to choose from", async () => {
  const { top, session, swap } = await repository();
  await swap("A.tsx", `"a"`, `"a" data-lienzo-variation="intro" data-lienzo-version="original"`);

  expect(await changeCommit.run(session, { message: "site: intro" })).toEqual({
    ok: false,
    reason: "A.tsx still holds versions to choose from; keep one and have the others removed",
  });
  expect(git(top, "log", "--format=%s").trim()).toBe("start");
});

test("an edit undone back to the last commit is no change", async () => {
  const { past, session, swap } = await repository();
  await swap("A.tsx", `"a"`, `"a p-4"`);
  await past.undo();

  expect(await changeList.run(session, {})).toMatchObject({ ok: true, data: [] });
  expect(await changeCommit.run(session, { message: "nothing" })).toEqual({
    ok: false,
    reason: "lienzo changed nothing since the last commit",
  });
});

test("a commit takes a file lienzo created, and the next one its removal", async () => {
  const { root, top, past, session } = await repository();
  const bytes = Buffer.from("%PDF-\xff\x00", "latin1");
  const hook = path.join(top, ".git", "hooks", "pre-commit");
  await copyIn(session, "public/menu.pdf", new Blob([bytes]));

  expect(await changeList.run(session, {})).toMatchObject({
    data: [{ file: "public/menu.pdf", foreign: null, diff: expect.stringContaining("Binary") }],
  });
  await mkdir(path.dirname(hook), { recursive: true });
  await writeFile(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  expect(await changeCommit.run(session, { message: "site: add it" })).toMatchObject({ ok: false });
  expect(git(top, "status", "--porcelain")).toBe("?? apps/site/public/\n");
  await rm(hook);

  expect(await changeCommit.run(session, { message: "site: add it" })).toMatchObject({ ok: true });
  expect(await readFile(path.join(root, "public/menu.pdf"))).toEqual(bytes);
  expect(git(top, "status", "--porcelain")).toBe("");
  expect(await changeList.run(session, {})).toMatchObject({ data: [] });

  await past.undo();
  expect(await changeList.run(session, {})).toMatchObject({
    data: [{ file: "public/menu.pdf", foreign: null }],
  });
  expect(await changeCommit.run(session, { message: "site: drop it" })).toMatchObject({ ok: true });
  expect(git(top, "status", "--porcelain")).toBe("");
});

test("a commit takes the work on a note, however the agent edited, and its undo", async () => {
  const { root, top, session, swap } = await repository();
  const at = (file: string) => path.join(root, file);
  const files = async () => {
    const listed = await changeList.run(session, {});
    if (!listed.ok) throw new Error(listed.reason);

    return (listed.data as ChangeData[]).map(({ file, foreign }) => [file, foreign]);
  };
  const rewrite = async (file: string, from: string, to: string) =>
    writeFile(at(file), (await readFile(at(file), "utf8")).replace(from, to));
  const agent = { ...session, by: "agent" } as const;

  await writeFile(at("C.tsx"), "<p>mine</p>\n");
  await swap("A.tsx", `"a"`, `"a p-4"`);
  await run(session, "note.add", { elements: `[{"at":"A.tsx:1:1"}]`, text: "do it" });
  await run(agent, "note.take", { id: "1" });
  await rewrite("A.tsx", ">A<", ">Agent<");
  await swap("A.tsx", "p-4", "p-8");
  await rm(at("B.tsx"));
  await writeFile(at("C.tsx"), "<p>theirs</p>\n");
  await writeFile(at("New.tsx"), "<p>new</p>\n");
  await run(agent, "note.resolve", { id: "1" });

  const held = "C.tsx is not in the last commit";
  const done = [
    ["A.tsx", null],
    ["B.tsx", null],
    ["C.tsx", held],
    ["New.tsx", null],
  ];
  expect(await files()).toEqual(done);

  expect(await run(session, "note.undo", { id: "1" })).toMatchObject({ ok: true });
  expect(await files()).toEqual([
    ["A.tsx", null],
    ["C.tsx", held],
  ]);
  expect(await run(session, "note.redo", { id: "1" })).toMatchObject({ ok: true });
  expect(await files()).toEqual(done);

  await rm(at("C.tsx"));
  expect(await changeCommit.run(session, { message: "site: do it" })).toMatchObject({ ok: true });
  expect(git(top, "status", "--porcelain")).toBe("");
  expect(git(top, "show", "HEAD:apps/site/A.tsx")).toBe(`<p className="a p-8">Agent</p>\n`);
});

test("a file with changes lienzo did not make is listed, and the commit refuses it", async () => {
  const { root, top, session, swap } = await repository();
  await writeFile(path.join(root, "B.tsx"), `<p className="b">Bee</p>\n`);
  await swap("B.tsx", `"b"`, `"b p-4"`);
  await swap("A.tsx", `"a"`, `"a p-4"`);
  await writeFile(path.join(root, "A.tsx"), `<p className="a p-4">Hand</p>\n`);

  expect(await changeList.run(session, {})).toMatchObject({
    data: [
      { file: "A.tsx", foreign: "A.tsx changed outside lienzo since lienzo wrote it" },
      { file: "B.tsx", foreign: "B.tsx held other changes before lienzo edited it" },
    ],
  });
  expect(await changeCommit.run(session, { message: "site: pad" })).toEqual({
    ok: false,
    reason: "A.tsx changed outside lienzo since lienzo wrote it; commit it by hand",
  });
  expect(git(top, "log", "--format=%s").trim()).toBe("start");
});

test("a commit by hand is a new start, and an edit by hand between two of lienzo's is foreign", async () => {
  const { root, top, session, swap } = await repository();
  const A = path.join(root, "A.tsx");
  await swap("A.tsx", `"a"`, `"a p-4"`);
  await writeFile(A, `<p className="a p-4">Hand</p>\n`);
  await swap("A.tsx", "p-4", "p-8");
  expect(await changeList.run(session, {})).toMatchObject({
    data: [{ file: "A.tsx", foreign: "A.tsx held other changes before lienzo edited it" }],
  });

  git(top, "commit", "--quiet", "-am", "by hand");
  await swap("A.tsx", "p-8", "p-2");
  expect(await changeCommit.run(session, { message: "site: pad" })).toMatchObject({ ok: true });
  expect(git(top, "show", "HEAD:apps/site/A.tsx")).toBe(`<p className="a p-2">Hand</p>\n`);
});

test("the changes need a dev server's session", async () => {
  const { root } = await repository();
  const project: Project = { root, name: "site", classAttribute: "className", tailwind: false };

  expect(await changeList.run(project, {})).toEqual({
    ok: false,
    reason: "no dev server serves the project; run lienzo dev",
  });
});

// A gh on PATH that answers for a repository whose default branch is main. It
// keeps its calls, the arguments of `pr create` and the open pull request in
// the repository's git directory, so each test's repository has its own.
const FAKE_GH = `#!/bin/sh
state="$(git rev-parse --git-common-dir)/fake-gh"
mkdir -p "$state"
printf '%s\\n' "$*" >> "$state/calls"
case "$1 $2" in
  "repo view") echo main ;;
  "pr list") cat "$state/pull" 2>/dev/null; true ;;
  "pr create")
    for arg in "$@"; do printf '%s\\n' "$arg"; done > "$state/create"
    echo https://github.com/o/r/pull/1 | tee "$state/pull" ;;
esac
`;

const bin = await mkdtemp(path.join(tmpdir(), "lienzo-gh-"));
await writeFile(path.join(bin, "gh"), FAKE_GH);
await chmod(path.join(bin, "gh"), 0o755);
const PATH = process.env.PATH;
const STATE = process.env.XDG_STATE_HOME;
const state = await mkdtemp(path.join(tmpdir(), "lienzo-state-"));
process.env.PATH = `${bin}:${PATH}`;
process.env.XDG_STATE_HOME = state;
afterAll(async () => {
  process.env.PATH = PATH;
  if (STATE === undefined) delete process.env.XDG_STATE_HOME;
  else process.env.XDG_STATE_HOME = STATE;
  await rm(state, { recursive: true, force: true });
});

async function withOrigin() {
  const repo = await repository();
  const origin = await mkdtemp(path.join(tmpdir(), "lienzo-origin-"));
  git(origin, "init", "--quiet", "--bare");
  git(repo.top, "remote", "add", "origin", origin);
  git(repo.top, "push", "--quiet", "origin", "main");
  const gh = (name: string) =>
    readFile(path.join(repo.top, ".git", "fake-gh", name), "utf8").catch(() => "");

  return { ...repo, origin, gh };
}

test("a proposal from the default branch starts a branch, pushes it and opens a pull request", async () => {
  const { top, origin, gh, session, swap } = await withOrigin();
  git(top, "branch", "lienzo/diseno-mas-aire-en-a");
  await swap("A.tsx", `"a"`, `"a p-4"`);

  const message = "Diseño: más aire en A\n\nEl botón respira.";
  const proposed = await changePropose.run(session, { message });
  expect(proposed).toMatchObject({
    ok: true,
    data: {
      branch: "lienzo/diseno-mas-aire-en-a-2",
      files: ["A.tsx"],
      pull: "https://github.com/o/r/pull/1",
      opened: true,
    },
  });
  expect(git(top, "branch", "--show-current").trim()).toBe("lienzo/diseno-mas-aire-en-a-2");
  expect(git(origin, "rev-parse", "lienzo/diseno-mas-aire-en-a-2")).toBe(
    git(top, "rev-parse", "HEAD"),
  );
  expect(git(top, "log", "-1", "--format=%B").trim()).toBe(message);
  expect((await gh("create")).split("\n")).toEqual([
    "pr",
    "create",
    "--base",
    "main",
    "--head",
    "lienzo/diseno-mas-aire-en-a-2",
    "--title",
    "Diseño: más aire en A",
    "--body",
    "El botón respira.",
    "",
    "Proposed from the lienzo canvas.",
    "",
    "- `A.tsx`",
    "",
  ]);

  // A second proposal adds a commit to the same branch and pull request.
  await swap("B.tsx", `"b"`, `"b p-4"`);
  const again = await changePropose.run(session, { message: "Diseño: más aire en B" });
  expect(again).toMatchObject({
    ok: true,
    data: { branch: "lienzo/diseno-mas-aire-en-a-2", files: ["B.tsx"], opened: false },
  });
  expect(git(origin, "log", "--format=%s", "lienzo/diseno-mas-aire-en-a-2").trim()).toBe(
    "Diseño: más aire en B\nDiseño: más aire en A\nstart",
  );
  expect((await gh("calls")).match(/^pr create/gm)).toHaveLength(1);
});

test("with nothing new on a branch, a proposal pushes it and opens its pull request", async () => {
  const { top, origin, gh, session } = await withOrigin();
  git(top, "switch", "--quiet", "-c", "site/pad");
  git(top, "commit", "--quiet", "--allow-empty", "-m", "site: pad by hand");

  expect(await changePropose.run(session, { message: "site: pad" })).toMatchObject({
    ok: true,
    data: { branch: "site/pad", commit: null, files: [], opened: true },
  });
  expect(git(origin, "rev-parse", "site/pad")).toBe(git(top, "rev-parse", "HEAD"));
  expect(await gh("create")).toContain("Proposed from the lienzo canvas.\n");
});

test("a proposal refuses before it commits or pushes anything", async () => {
  const bare = await repository();
  await bare.swap("A.tsx", `"a"`, `"a p-4"`);
  expect(await changePropose.run(bare.session, { message: "site: pad" })).toEqual({
    ok: false,
    reason: "the repository has no origin remote to push to",
  });

  const { root, top, gh, session, swap } = await withOrigin();
  expect(await changePropose.run(session, { message: "site: pad" })).toEqual({
    ok: false,
    reason: "lienzo changed nothing since the last commit",
  });

  await swap("A.tsx", `"a"`, `"a p-4"`);
  await writeFile(path.join(root, "A.tsx"), `<p className="a p-4">Hand</p>\n`);
  expect(await changePropose.run(session, { message: "site: pad" })).toEqual({
    ok: false,
    reason: "A.tsx changed outside lienzo since lienzo wrote it; commit it by hand",
  });
  expect(git(top, "branch", "--show-current").trim()).toBe("main");
  expect(git(top, "log", "--format=%s").trim()).toBe("start");
  expect(await gh("create")).toBe("");
});
