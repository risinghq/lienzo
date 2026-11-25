import path from "node:path";
import { commitFiles, diffOf, hasHead, headText } from "../project/git.ts";
import type { Project, Session, Written } from "../project/project.ts";
import type { ChangeData, CommitData, Result } from "../protocol.ts";
import { need, type Command } from "./command.ts";

type Listed = { ok: true; changes: ChangeData[] } | { ok: false; reason: string };

// Why the file holds more than lienzo wrote, or null when it holds only that.
function foreignOf(entry: Written, head: string | undefined, now: string): string | null {
  if (head === undefined) return `${entry.file} is not in the last commit`;
  if (head !== entry.base) return `${entry.file} held other changes before lienzo edited it`;
  if (now !== entry.wrote) return `${entry.file} changed outside lienzo since lienzo wrote it`;

  return null;
}

async function changeOf(root: string, entry: Written): Promise<ChangeData | undefined> {
  const now = await Bun.file(path.join(root, entry.file)).text();
  const head = await headText(root, entry.file);
  if (now === head) return undefined;

  return {
    file: entry.file,
    diff: await diffOf(root, entry.file),
    foreign: foreignOf(entry, head, now),
  };
}

async function listed(project: Project): Promise<Listed> {
  const session: Session | undefined = project.session;
  if (!session) return { ok: false, reason: "no dev server serves the project; run lienzo dev" };
  if (!(await hasHead(project.root))) {
    return { ok: false, reason: "the project is not in a git repository with a commit" };
  }

  const found = await Promise.all(session.written().map((entry) => changeOf(project.root, entry)));
  const changes = found.filter((change) => change !== undefined);

  return { ok: true, changes: changes.sort((a, b) => a.file.localeCompare(b.file)) };
}

export const changeList: Command = {
  name: "change.list",
  does: "Lists each file the running dev server's edits changed since the last commit, with its diff, and why a file holds changes lienzo did not make.",
  params: {},
  async run(project): Promise<Result> {
    const found = await listed(project);
    if (!found.ok) return found;

    return { ok: true, changed: [], data: found.changes };
  },
};

export const changeCommit: Command = {
  name: "change.commit",
  does: "Commits the files change.list lists, and nothing else. Refuses when one of them holds changes lienzo did not make.",
  params: { message: "the commit message" },
  async run(project, params): Promise<Result> {
    const message = need(params, "message").trim();
    if (!message) return { ok: false, reason: "the commit message is empty" };

    const found = await listed(project);
    if (!found.ok) return found;
    if (found.changes.length === 0)
      return { ok: false, reason: "lienzo changed nothing since the last commit" };

    const foreign = found.changes.find((change) => change.foreign !== null);
    if (foreign) return { ok: false, reason: `${foreign.foreign}; commit it by hand` };

    const files = found.changes.map((change) => change.file);
    const made = await commitFiles(project.root, files, message);
    if (!made.ok) return made;

    project.session!.committed(files);
    const data: CommitData = { commit: made.commit, files };

    return { ok: true, changed: [], data };
  },
};
