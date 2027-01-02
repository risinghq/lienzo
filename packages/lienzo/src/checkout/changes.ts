import { chmod, lstat, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { Change } from "./change.ts";

const OWNER_RUNS = 0o100;
const EVERYONE_RUNS = 0o111;

// The text of the bytes, or undefined when they are not UTF-8.
function textOf(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

async function changeOf(dir: string, name: string): Promise<Change | undefined> {
  const file = path.join(dir, name);
  const stats = await lstat(file).catch(() => undefined);
  if (!stats) return { path: name, content: null };
  // Git lists a repository inside this one as a folder, and a link points at a
  // file of the machine.
  if (!stats.isFile()) return undefined;

  const bytes = await Bun.file(file).bytes();
  const text = textOf(bytes);

  return {
    path: name,
    ...(text === undefined
      ? { content: Buffer.from(bytes).toString("base64"), encoding: "base64" }
      : { content: text }),
    ...(stats.mode & OWNER_RUNS ? { isExecutable: true } : {}),
  };
}

// The files that differ from the checkout, new ones included and ignored ones
// not.
export async function changesOf(dir: string): Promise<Change[]> {
  const listing = ["git", "ls-files", "--modified", "--others", "--exclude-standard", "-z"];
  const child = Bun.spawn(listing, { cwd: dir, stdout: "pipe" });
  // A deleted file is listed once as modified and once as deleted.
  const names = new Set((await new Response(child.stdout).text()).split("\0").filter(Boolean));
  const changes = await Promise.all([...names].sort().map((name) => changeOf(dir, name)));

  return changes.filter((change) => change !== undefined);
}

// Makes `changes` in a checkout of the commit they were taken from, so that
// `changesOf` answers them again.
export async function applyChanges(dir: string, changes: Change[]): Promise<void> {
  await Promise.all(
    changes.map(async ({ path: name, content, encoding, isExecutable }) => {
      const file = path.join(dir, name);
      if (content === null) return rm(file, { force: true });

      // Writing makes the folders a new file is in.
      await Bun.write(file, encoding ? Buffer.from(content, encoding) : content);
      const { mode } = await stat(file);
      await chmod(file, isExecutable ? mode | OWNER_RUNS : mode & ~EVERYONE_RUNS);
    }),
  );
}
