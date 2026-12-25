import path from "node:path";
import { contentAt } from "../project/content.ts";
import {
  changedOf,
  commitFiles,
  currentBranch,
  diffOf,
  hasBranch,
  hasHead,
  hasRemote,
  headText,
  pushBranch,
  startBranch,
} from "../project/git.ts";
import { createPull, defaultBranch, openPull, type Pull } from "../project/github.ts";
import type { Ledger, Step } from "../project/ledger.ts";
import type { Project } from "../project/project.ts";
import {
  VARIATION,
  type ChangeData,
  type CommitData,
  type ProposeData,
  type Result,
} from "../protocol.ts";
import { need, type Command } from "./command.ts";

type Listed = { ok: true; changes: ChangeData[] } | { ok: false; reason: string };

// Why the file holds more than lienzo wrote since the last commit, or null when
// it holds only that.
function foreignOf(ledger: Ledger, change: Step): string | null {
  const { file, before, after } = change;
  if (ledger.leads(change)) return null;
  if (!ledger.knows(file, after)) return `${file} changed outside lienzo since lienzo wrote it`;
  if (before === undefined) return `${file} is not in the last commit`;

  return `${file} held other changes before lienzo edited it`;
}

async function changeOf(
  root: string,
  ledger: Ledger,
  file: string,
): Promise<ChangeData | undefined> {
  const [before, after] = await Promise.all([
    headText(root, file),
    contentAt(path.join(root, file)),
  ]);
  if (before === after) return undefined;

  return {
    file,
    diff: await diffOf(root, file, before === undefined),
    foreign: foreignOf(ledger, { file, before, after }),
  };
}

async function listed(project: Project): Promise<Listed> {
  const { session } = project;
  if (!session) return { ok: false, reason: "no dev server serves the project; run lienzo dev" };
  if (!(await hasHead(project.root))) {
    return { ok: false, reason: "the project is not in a git repository with a commit" };
  }

  const { ledger } = session;
  // The ledger names files whose work was committed long ago too.
  const files = await changedOf(project.root, ledger.files());
  const found = await Promise.all(files.map((file) => changeOf(project.root, ledger, file)));
  const changes = found.filter((change) => change !== undefined);

  return { ok: true, changes: changes.sort((a, b) => a.file.localeCompare(b.file)) };
}

export const changeList: Command = {
  name: "change.list",
  does: "Lists each file lienzo and its agents changed since the last commit, with its diff, and why a file holds changes lienzo did not make.",
  params: {},
  async run(project): Promise<Result> {
    const found = await listed(project);
    if (!found.ok) return found;

    return { ok: true, changed: [], data: found.changes };
  },
};

export const editsList: Command = {
  name: "edits.list",
  does: "Lists the running dev server's edits not undone, oldest first, and whether a person or an agent made each.",
  params: {},
  async run(project): Promise<Result> {
    if (!project.session) {
      return { ok: false, reason: "no dev server serves the project; run lienzo dev" };
    }

    return { ok: true, changed: [], data: project.session.edits() };
  },
};

const NOTHING = "lienzo changed nothing since the last commit";

async function holdsVersions(root: string, { file }: ChangeData): Promise<boolean> {
  const source = Bun.file(path.join(root, file));

  return (await source.exists()) && (await source.text()).includes(VARIATION);
}

// The changes a commit may take, or why it may not: a file that holds work
// lienzo did not make is committed by hand, and one that holds versions of an
// element waits until a person keeps one.
async function committable(project: Project): Promise<Listed> {
  const found = await listed(project);
  if (!found.ok) return found;

  for (const change of found.changes) {
    if (!(await holdsVersions(project.root, change))) continue;

    const reason = `${change.file} still holds versions to choose from; keep one and have the others removed`;
    return { ok: false, reason };
  }

  const foreign = found.changes.find((change) => change.foreign !== null);
  if (foreign) return { ok: false, reason: `${foreign.foreign}; commit it by hand` };

  return found;
}

async function commit(project: Project, changes: ChangeData[], message: string) {
  const files = changes.map((change) => change.file);
  const made = await commitFiles(project.root, files, message);

  return { made, files };
}

function messageOf(params: Record<string, string>): string {
  const message = need(params, "message").trim();
  if (!message) throw new Error("the commit message is empty");

  return message;
}

export const changeCommit: Command = {
  name: "change.commit",
  does: "Commits the files change.list lists, and nothing else. Refuses when one of them holds changes lienzo did not make.",
  params: { message: "the commit message" },
  async run(project, params): Promise<Result> {
    const message = messageOf(params);
    const found = await committable(project);
    if (!found.ok) return found;
    if (found.changes.length === 0) return { ok: false, reason: NOTHING };

    const { made, files } = await commit(project, found.changes, message);
    if (!made.ok) return made;
    const data: CommitData = { commit: made.commit, files };

    return { ok: true, changed: [], data };
  },
};

const REMOTE = "origin";

// A branch name from the message's first line, free in the repository.
async function freeBranch(root: string, title: string): Promise<string> {
  const slug = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  const base = `lienzo/${slug || "cambios"}`;

  let name = base;
  for (let n = 2; await hasBranch(root, name); n++) name = `${base}-${n}`;

  return name;
}

function bodyOf(message: string, files: string[]): string {
  const rest = message.split("\n").slice(1).join("\n").trim();
  const list = files.map((file) => `- \`${file}\``).join("\n");
  const proposed = `Proposed from the lienzo canvas.${list ? `\n\n${list}` : ""}`;

  return rest ? `${rest}\n\n${proposed}` : proposed;
}

// The branch's open pull request, or a new one when it has none. A push to a
// branch with one open already updates it.
async function pullFrom(
  root: string,
  pull: Pull,
): Promise<{ ok: true; url: string; opened: boolean } | { ok: false; reason: string }> {
  const open = await openPull(root, pull.head);
  if (!open.ok) return open;
  if (open.value) return { ok: true, url: open.value, opened: false };

  const made = await createPull(root, pull);

  return made.ok ? { ok: true, url: made.value, opened: true } : made;
}

export const changePropose: Command = {
  name: "change.propose",
  does: "Commits the files change.list lists, pushes the branch and opens a pull request with gh. On the default branch it first starts a branch named from the message. With nothing new to commit, it pushes the current branch and opens or finds its pull request.",
  params: { message: "the commit message; its first line is the pull request's title" },
  async run(project, params): Promise<Result> {
    const message = messageOf(params);
    const found = await committable(project);
    if (!found.ok) return found;

    const root = project.root;
    if (!(await hasRemote(root, REMOTE)))
      return { ok: false, reason: `the repository has no ${REMOTE} remote to push to` };
    const base = await defaultBranch(root);
    if (!base.ok) return { ok: false, reason: `gh could not read the repository: ${base.reason}` };

    const current = await currentBranch(root);
    const onBase = current === undefined || current === base.value;
    if (onBase && found.changes.length === 0) return { ok: false, reason: NOTHING };

    const title = message.split("\n")[0]!.trim();
    const branch = current !== undefined && !onBase ? current : await freeBranch(root, title);
    if (onBase) {
      const started = await startBranch(root, branch);
      if (!started.ok) return started;
    }

    let made: string | null = null;
    let files: string[] = [];
    if (found.changes.length > 0) {
      const done = await commit(project, found.changes, message);
      if (!done.made.ok) return done.made;
      made = done.made.commit;
      files = done.files;
    }

    const pushed = await pushBranch(root, REMOTE, branch);
    if (!pushed.ok) return { ok: false, reason: `${branch} was not pushed: ${pushed.reason}` };

    const pull = await pullFrom(root, {
      base: base.value,
      head: branch,
      title,
      body: bodyOf(message, files),
    });
    if (!pull.ok) return pull;
    const data: ProposeData = { branch, commit: made, files, pull: pull.url, opened: pull.opened };

    return { ok: true, changed: [], data };
  },
};
