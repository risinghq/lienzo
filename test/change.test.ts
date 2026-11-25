import { expect, test } from "bun:test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { changeCommit, changeList } from "../src/commands/change.ts";
import { editFile } from "../src/commands/file.ts";
import { history } from "../src/project/history.ts";
import type { Project } from "../src/project/project.ts";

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

  git(top, "init", "--quiet");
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

test("the changes need a dev server's session", async () => {
  const { root } = await repository();
  const project: Project = { root, name: "site", classAttribute: "className", tailwind: false };

  expect(await changeList.run(project, {})).toEqual({
    ok: false,
    reason: "no dev server serves the project; run lienzo dev",
  });
});
