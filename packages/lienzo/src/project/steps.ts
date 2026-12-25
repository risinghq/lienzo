// The file that holds a project's ledger between runs of its dev server: one
// JSON line per step, with digests in place of texts.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Noted, Steps } from "./ledger.ts";
import { stateFolder } from "./state.ts";

// About 4 MB of lines, far more than the work between two commits.
const MOST_STEPS = 20_000;

const lineOf = (step: Noted) => `${JSON.stringify(step)}\n`;

// A server killed while it wrote leaves half a line.
function parsed(line: string): Noted[] {
  try {
    return [JSON.parse(line) as Noted];
  } catch {
    return [];
  }
}

function readSteps(file: string): Noted[] {
  try {
    return readFileSync(file, "utf8").split("\n").flatMap(parsed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export function stepsOf(root: string): Steps {
  const folder = stateFolder(root);
  const file = path.join(folder, "steps.jsonl");
  const known = readSteps(file).slice(-MOST_STEPS);

  // Written again without a half line, which would spoil the one after it.
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, known.map(lineOf).join(""));

  return { known, keep: (step) => appendFileSync(file, lineOf(step)) };
}
