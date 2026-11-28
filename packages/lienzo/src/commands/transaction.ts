import type { Result } from "../protocol.ts";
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

    return { name, params: params as Call["params"] };
  });
}

// What the edit log keeps of a staged call list: per file, the digest of its
// text before the first call and after the last.
function filesOf(changes: { file: string; before: string; after: string }[]) {
  const files = new Map<string, { file: string; before: string; after: string }>();
  for (const change of changes) {
    const known = files.get(change.file);
    files.set(change.file, {
      file: change.file,
      before: known?.before ?? digest(change.before),
      after: digest(change.after),
    });
  }

  return [...files.values()];
}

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
    does: "Runs calls as one edit. If one is refused, nothing is written. Otherwise every file is written and undo steps back over each call.",
    params: { calls: CALLS },
    async run(project, params): Promise<Result> {
      const staged = await stage(project, callsOf(need(params, "calls")), dispatch);
      if (!staged.ok) return staged;

      return await commitStaged(project, staged.changes);
    },
  };
}
