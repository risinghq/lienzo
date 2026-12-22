import { perFile } from "../project/history.ts";
import { movedBy } from "../project/moved.ts";
import type { Change } from "../project/project.ts";
import { COMMITTING, type Result } from "../protocol.ts";
import { need, type Command } from "./command.ts";
import { commitStaged, digest, stage, type Call, type Dispatch } from "./stage.ts";

function callsOf(text: string): Call[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("calls is a JSON array of one or more { name, params }");
  }

  return parsed.map((entry) => {
    const { name, params } = entry as { name?: unknown; params?: unknown };
    if (typeof name !== "string" || typeof params !== "object" || params === null) {
      throw new Error("each call is { name, params }");
    }
    if (name === "transaction") throw new Error("a transaction does not hold another");
    // A note is saved at once, so a refused or trial list could not take it back.
    if (COMMITTING.has(name) || name.startsWith("note."))
      throw new Error(`${name} runs on its own, not in a list of calls`);

    return { name, params: params as Call["params"] };
  });
}

function followedOf(text: string): string[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || parsed.some((at) => typeof at !== "string")) {
    throw new Error("follow is a JSON array of locations");
  }

  return parsed as string[];
}

// What the edit log keeps of a staged call list: per file, the digest of its
// text before the first call and after the last.
const filesOf = (changes: Change[]) =>
  perFile(changes).map(({ file, before, after }) => ({
    file,
    before: digest(before),
    after: digest(after),
  }));

const CALLS = "a JSON array of { name, params }, run in order";

export function touchesOf(dispatch: Dispatch): Command {
  return {
    name: "touches",
    does: "Runs calls without writing and lists the files they would change, with the digest of each file's text before and after.",
    params: { calls: CALLS },
    async run(project, params): Promise<Result> {
      const staged = await stage(project, callsOf(need(params, "calls")), dispatch);
      if (!staged.ok) return staged;

      return { ok: true, changed: [], data: filesOf(staged.changes) };
    },
  };
}

export function transactionOf(dispatch: Dispatch): Command {
  return {
    name: "transaction",
    does: "Runs calls as one edit. If one is refused, nothing is written. Otherwise every file is written, and one undo takes the whole edit back.",
    params: { calls: CALLS },
    optional: { follow: "a JSON array of locations, whose places after the edit it returns" },
    async run(project, params): Promise<Result> {
      const followed = params.follow === undefined ? undefined : followedOf(params.follow);
      const staged = await stage(project, callsOf(need(params, "calls")), dispatch);
      if (!staged.ok) return staged;

      return await commitStaged(
        project,
        staged.changes,
        followed && movedBy(staged.changes, followed),
      );
    },
  };
}
