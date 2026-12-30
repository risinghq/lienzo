// Snapshots of a project's files, as trees in a git store of lienzo's own. The
// project's repository is only read, to learn which files are its.
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import type { Worked } from "./project.ts";
import { serial, type Serial } from "./serial.ts";
import { spawnIn, type Run } from "./spawn.ts";
import { stateFolder } from "./state.ts";

// A file between two trees. `gone` when the second tree lacks it, and `link`
// when it is a symbolic link in one of them.
export type Differing = { file: string; gone: boolean; link: boolean };

const GITLINK = "160000";
const SYMLINK = "120000";

const split = (out: string) => out.split("\0").filter(Boolean);
const joined = (files: string[]) => files.map((file) => `${file}\0`).join("");

// The user's git settings stay out, since a filter or a line-ending rule would
// give back other bytes than it took.
const ALONE = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

async function gitRun(
  root: string,
  args: string[],
  input?: string,
  env?: Record<string, string>,
): Promise<Run> {
  const store = path.join(stateFolder(root), "turns.git");
  const argv = ["git", `--git-dir=${store}`, `--work-tree=${root}`, "--literal-pathspecs", ...args];
  const run = await spawnIn(root, argv, { env: { ...ALONE, ...env }, input });
  if (!run.ok) throw new Error(run.err || `git ${args[0]} failed`);

  return run;
}

const git = async (...given: Parameters<typeof gitRun>) => (await gitRun(...given)).out;

// What writes the index of a store waits its turn, since git refuses a second
// writer.
const writers = new Map<string, Serial>();

function inTurn<T>(root: string, task: () => Promise<T>): Promise<T> {
  const writer = writers.get(root) ?? serial();
  writers.set(root, writer);

  return writer(task);
}

async function ensureStore(root: string) {
  const store = path.join(stateFolder(root), "turns.git");
  if (await Bun.file(path.join(store, "HEAD")).exists()) return;

  // It holds the project's source, so other users of the machine cannot read it.
  await mkdir(store, { recursive: true, mode: 0o700 });
  const made = await spawnIn(root, ["git", "init", "--quiet", "--bare", "--template=", store], {
    env: ALONE,
  });
  if (!made.ok) throw new Error(made.err || "git init failed");
  await Bun.write(
    path.join(store, "info", "attributes"),
    "* -text -filter -ident -working-tree-encoding\n",
  );

  // What the project's repository holds is not stored a second time.
  const objects = await spawnIn(root, [
    "git",
    "rev-parse",
    "--path-format=absolute",
    "--git-path",
    "objects",
  ]);
  await Bun.write(path.join(store, "objects", "info", "alternates"), objects.out);
}

async function treeOf(root: string, files: string[]): Promise<string> {
  // A file the store knows and the project deleted is not among `files`.
  const known = split(await git(root, ["ls-files", "-z"]));
  await git(
    root,
    ["update-index", "--add", "--remove", "--replace", "-z", "--stdin"],
    joined([...new Set([...files, ...known])]),
  );

  return (await git(root, ["write-tree"])).trim();
}

// The project's files that git does not ignore, or undefined when it has none:
// outside a repository, or in a folder that one ignores.
export async function filesOf(root: string): Promise<string[] | undefined> {
  const [tracked, others] = await Promise.all([
    spawnIn(root, ["git", "ls-files", "-z", "--stage"]),
    spawnIn(root, ["git", "ls-files", "-z", "--others", "--exclude-standard"]),
  ]);
  if (!tracked.ok || !others.ok) return undefined;

  const files = [
    ...split(tracked.out)
      .filter((row) => !row.startsWith(GITLINK))
      .map((row) => row.slice(row.indexOf("\t") + 1)),
    // A repository inside the project is listed as a folder.
    ...split(others.out).filter((file) => !file.endsWith("/")),
  ];

  return files.length > 0 ? files : undefined;
}

async function take(root: string): Promise<string | undefined> {
  const files = await filesOf(root);
  if (!files) return undefined;

  await ensureStore(root);
  try {
    return await treeOf(root, files);
  } catch {
    // The project's repository can prune an object the index counts on. An
    // index made afresh stores the file here instead.
    await rm(path.join(stateFolder(root), "turns.git", "index"), { force: true });

    return treeOf(root, files);
  }
}

// The tree of the project's files as they are now, or undefined when the
// project is not in a git repository.
export const snapshot = (root: string) => inTurn(root, () => take(root));

export async function differing(root: string, from: string, to: string): Promise<Differing[]> {
  const fields = split(await git(root, ["diff-tree", "-r", "-z", "--no-renames", from, to]));

  return Array.from({ length: fields.length / 2 }, (_, at) => {
    // Its mode in each tree, its hash in each, and what became of it.
    const about = fields[at * 2]!;

    return {
      file: fields[at * 2 + 1]!,
      gone: about.endsWith("D"),
      link: about.includes(SYMLINK),
    };
  });
}

// What the files hold in two trees. A symbolic link is left out: written as a
// file, it would change the one it names.
export async function between(
  root: string,
  from: string,
  to: string,
  differing: Differing[],
): Promise<Worked[]> {
  const bytesIn = (tree: string, file: string) =>
    gitRun(root, ["cat-file", "blob", `${tree}:${file}`]).then(
      ({ bytes }) => bytes,
      () => undefined,
    );
  const files = differing.filter(({ link }) => !link);

  return Promise.all(
    files.map(async ({ file }) => {
      const [before, after] = await Promise.all([bytesIn(from, file), bytesIn(to, file)]);

      return { file, before, after };
    }),
  );
}

// A tree like `tree`, but with these files as `other` has them or lacks them.
export async function overlaid(
  root: string,
  tree: string,
  other: string,
  files: string[],
): Promise<string> {
  if (files.length === 0) return tree;

  const wanted = new Set(files);
  const rows = split(await git(root, ["ls-tree", "-r", "-z", "--full-tree", other])).filter((row) =>
    wanted.has(row.slice(row.indexOf("\t") + 1)),
  );
  // Mode 0 takes a file out of the index, and the rows put back those `other` has.
  const removals = files.map((file) => `0 ${"0".repeat(40)}\t${file}`);

  const index = path.join(stateFolder(root), "turns.git", `index-${crypto.randomUUID()}`);
  const apart = { GIT_INDEX_FILE: index };
  try {
    await git(root, ["read-tree", tree], undefined, apart);
    await git(root, ["update-index", "-z", "--index-info"], joined([...removals, ...rows]), apart);

    return (await git(root, ["write-tree"], undefined, apart)).trim();
  } finally {
    await rm(index, { force: true });
  }
}

// Puts the files back as the tree has them, and deletes those it lacks.
export async function restore(root: string, tree: string, files: Differing[]) {
  const kept = files.filter(({ gone }) => !gone).map(({ file }) => file);
  if (kept.length > 0) {
    const args = ["checkout", "--quiet", tree, "--pathspec-from-file=-", "--pathspec-file-nul"];
    await inTurn(root, () => git(root, args, joined(kept)));
  }

  for (const { file, gone } of files) {
    if (gone) await rm(path.join(root, file), { force: true });
  }
}
