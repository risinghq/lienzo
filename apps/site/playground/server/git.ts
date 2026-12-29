// The repository of the playground: one commit, which holds the files as they
// were when the page opened.
import { createTwoFilesPatch } from "diff";
import path from "path-browserify";
import { has, readText } from "./files.ts";
import { committed } from "./project.ts";

const NO_COMMIT = {
  ok: false as const,
  reason: "This playground has no repository. On your project, this makes the commit.",
};

const textAt = (root: string, file: string) => {
  const whole = path.join(root, file);

  return has(whole) ? readText(whole) : undefined;
};

export const hasHead = async () => true;

export const headText = async (_: string, file: string) => committed.get(file);

export async function diffOf(root: string, file: string): Promise<string> {
  const before = committed.get(file) ?? "";
  const after = textAt(root, file) ?? "";

  return createTwoFilesPatch(`a/${file}`, `b/${file}`, before, after, "", "", { context: 3 });
}

export const changedOf = async (root: string, files: string[]) =>
  files.filter((file) => textAt(root, file) !== committed.get(file));

export const commitFiles = async () => NO_COMMIT;
export const startBranch = async () => NO_COMMIT;
export const pushBranch = async () => NO_COMMIT;
export const currentBranch = async () => "main";
export const hasBranch = async () => false;

// `change.propose` asks this first, so its answer is the one a person reads.
export async function hasRemote(): Promise<boolean> {
  throw new Error(
    "This playground has no repository. On your project, this opens the pull request.",
  );
}
