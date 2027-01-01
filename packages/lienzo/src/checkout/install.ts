import { existsSync } from "node:fs";
import path from "node:path";
import { exec } from "./exec.ts";

// What installs a project's dependencies, and the folder it runs in.
export type Install = { command: string; cwd: string };

// Each lockfile lienzo knows, with the command that installs exactly what it
// locks, or none when the right command depends on the tool's version.
const LOCKS: [string, string | undefined][] = [
  ["bun.lock", "bun install --frozen-lockfile"],
  ["bun.lockb", "bun install --frozen-lockfile"],
  ["package-lock.json", "npm ci"],
  ["pnpm-lock.yaml", undefined],
  ["yarn.lock", undefined],
];

const exists = (file: string) => Bun.file(file).exists();

// The nearest folder at or above the root that holds a lockfile, up to the
// repository's top, where a workspace keeps its one lockfile.
async function lockOf(root: string): Promise<{ dir: string; lock: string } | undefined> {
  for (let dir = root; ; dir = path.dirname(dir)) {
    for (const [lock] of LOCKS) if (await exists(path.join(dir, lock))) return { dir, lock };

    const top = existsSync(path.join(dir, ".git")) || path.dirname(dir) === dir;
    if (top) return undefined;
  }
}

// A folder that a shell reads as one word and Bun as a path, not a pattern.
const PLAIN_FOLDER = /^[\w@.-]+(\/[\w@.-]+)*$/;

// The flags that limit Bun's install to the project's workspace, the ones it
// depends on, and the root, whose tools every workspace may use. Empty when the
// lockfile does not list the project's folder as a workspace.
async function filterOf(root: string, { dir, lock }: { dir: string; lock: string }) {
  const folder = path.relative(dir, root).split(path.sep).join("/");
  if (lock !== "bun.lock" || !PLAIN_FOLDER.test(folder)) return "";

  const locked = await Bun.file(path.join(dir, lock)).text();

  return locked.includes(`\n    "${folder}": {`) ? ` --filter ./ --filter ./${folder}` : "";
}

// The install for the project at the root: the configured command, or the
// one its lockfile picks, in the lockfile's folder.
export async function installOf(root: string, configured?: string): Promise<Install> {
  const found = await lockOf(root);
  if (!found) {
    if (configured) return { command: configured, cwd: root };
    throw new Error("no lockfile at or above the project; set install in the project's settings");
  }

  if (configured) return { command: configured, cwd: found.dir };

  const command = LOCKS.find(([lock]) => lock === found.lock)![1];
  if (!command) {
    throw new Error(`${found.lock} has no default install; set install in the project's settings`);
  }

  return { command: command + (await filterOf(root, found)), cwd: found.dir };
}

// Installs the dependencies of the project at the root.
export async function install(root: string, configured?: string): Promise<void> {
  const { command, cwd } = await installOf(root, configured);
  const attempt = () => exec(cwd, ["sh", "-c", command], { isShown: true });

  // A package registry sometimes serves a truncated tarball; the second try gets a whole one.
  await attempt().catch(attempt);
}
