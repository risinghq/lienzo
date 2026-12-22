import { API } from "../protocol.ts";
import { bytesOf, type Frame, type RequestHead, type ResponseHead } from "./frame.ts";

export type Approve = (command: string, message: string) => Promise<boolean>;

const GATED = new Set(["change.commit", "change.propose"]);
const RUN = `${API}run`;

type Run = { name?: unknown; params?: { message?: unknown } };

function runOf({ head, body }: Frame<RequestHead>): Run | undefined {
  if (head.method !== "POST" || head.path.split("?")[0] !== RUN) return;

  try {
    return JSON.parse(new TextDecoder().decode(body)) as Run;
  } catch {
    return undefined;
  }
}

function refusal(id: number, reason: string): Frame<ResponseHead> {
  return {
    head: { id, status: 200, headers: [["content-type", "application/json"]] },
    body: bytesOf(JSON.stringify({ ok: false, reason })),
  };
}

export async function declined(
  request: Frame<RequestHead>,
  approve: Approve,
): Promise<Frame<ResponseHead> | undefined> {
  const run = runOf(request);
  if (typeof run?.name !== "string" || !GATED.has(run.name)) return undefined;

  const message = typeof run.params?.message === "string" ? run.params.message : "";
  if (await approve(run.name, message)) return undefined;

  return refusal(request.head.id, "the developer did not accept it");
}
