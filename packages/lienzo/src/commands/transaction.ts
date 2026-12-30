import { perFile } from "../project/history.ts";
import type { Change } from "../project/project.ts";
import { COMMITTING, type Result } from "../protocol.ts";
import { need, type Command, type Params } from "./command.ts";
import { commitStaged, digest, stage, type Call, type Dispatch } from "./stage.ts";

type TitleOf = (name: string, params: Params) => string;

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

// What the edit log keeps of a staged call list: per file, the digest of its
// text before the first call and after the last.
const filesOf = (changes: Change[]) =>
  perFile(changes).map(({ file, before = "", after = "" }) => ({
    file,
    before: digest(before),
    after: digest(after),
  }));

const CALLS =
  "a JSON array of { name, params }, run in order. As `at` or `to`, $1 is the element the first call answers with, such as the one element.insert added, and $2 that of the second";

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

// Named from its calls: the first, and how many others do something else.
function titleOfCalls(calls: Call[], titleOf: TitleOf): string {
  const [first = "Edit", ...others] = new Set(calls.map((call) => titleOf(call.name, call.params)));

  return others.length === 0 ? first : `${first} and ${others.length} more`;
}

export function transactionOf(dispatch: Dispatch, titleOf: TitleOf): Command {
  return {
    name: "transaction",
    title: ({ calls = "[]" }) => titleOfCalls(callsOf(calls), titleOf),
    does: "Runs calls as one edit. If one is refused, nothing is written. Otherwise every file is written, and one undo takes the whole edit back. When calls name an element as $1, it returns the last of those as `at`.",
    params: { calls: CALLS },
    async run(project, params): Promise<Result> {
      const staged = await stage(project, callsOf(need(params, "calls")), dispatch);
      if (!staged.ok) return staged;

      const written = await commitStaged(project, staged.changes);
      if (!written.ok || staged.named === undefined) return written;

      return { ...written, data: { at: staged.named } };
    },
  };
}
