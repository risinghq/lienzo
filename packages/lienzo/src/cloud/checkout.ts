import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Checkout } from "./link.ts";

async function git(cwd: string, ...args: string[]): Promise<string> {
  const run = Bun.spawn(["git", ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  const [out, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);

  return code === 0 ? out.trim() : "";
}

// OWNER/NAME of a GitHub remote URL, https or ssh.
export function repoOf(remote: string): string | undefined {
  return /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(remote)?.[1];
}

// The repository around `dir`, read from git and the disk.
export async function checkoutOf(dir: string): Promise<Checkout> {
  const top = await git(dir, "rev-parse", "--show-toplevel");
  if (!top) throw new Error(`${dir} is not in a git repository`);

  const read = async (file: string) =>
    readFile(path.join(top, file), "utf8").catch(() => undefined);
  const root = path.relative(top, path.resolve(dir)).split(path.sep).join("/");

  return {
    repo: repoOf(await git(dir, "remote", "get-url", "origin")),
    root,
    paths: (await git(top, "ls-files", "-z")).split("\0").filter(Boolean),
    read,
    config: await read(root === "" ? "lienzo.json" : `${root}/lienzo.json`),
  };
}
