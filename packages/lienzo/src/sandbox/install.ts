import { existsSync } from "node:fs";
import path from "node:path";
import { CONFIG } from "../project/config.ts";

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

// The install for the project at the root: the configured command, or the
// one its lockfile picks, in the lockfile's folder.
export async function installOf(root: string, configured?: string): Promise<Install> {
  const found = await lockOf(root);
  if (!found) {
    if (configured) return { command: configured, cwd: root };
    throw new Error(`no lockfile at or above the project; set install in ${CONFIG}`);
  }

  const command = configured ?? LOCKS.find(([lock]) => lock === found.lock)![1];
  if (!command) throw new Error(`${found.lock} has no default install; set install in ${CONFIG}`);

  return { command, cwd: found.dir };
}
