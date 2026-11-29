import { API } from "../protocol.ts";
import type { Frame } from "./frame.ts";

export type Approve = (command: string, message: string) => Promise<boolean>;

const GATED = new Set(["change.commit", "change.propose"]);
const RUN = `${API}run`;

type Run = { name?: unknown; params?: { message?: unknown } };

function runOf(request: Frame): Run | undefined {
  const head = request.head;
  if (!("method" in head) || head.method !== "POST" || head.path.split("?")[0] !== RUN) return;

  try {
    return JSON.parse(new TextDecoder().decode(request.body)) as Run;
  } catch {
    return undefined;
  }
}

function refusal(request: Frame, reason: string): Frame {
  const id = request.head.id;

  return {
    head: { id, status: 200, headers: [["content-type", "application/json"]] },
    body: new TextEncoder().encode(JSON.stringify({ ok: false, reason })),
  };
}

export async function declined(request: Frame, approve: Approve): Promise<Frame | undefined> {
  const run = runOf(request);
  if (typeof run?.name !== "string" || !GATED.has(run.name)) return undefined;

  const message = typeof run.params?.message === "string" ? run.params.message : "";
  if (await approve(run.name, message)) return undefined;

  return refusal(request, "the developer did not accept it");
}
