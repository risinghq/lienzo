import { API, COMMITTING, MCP } from "../protocol.ts";
import { bytesOf, type Frame, type RequestHead, type ResponseHead } from "./frame.ts";

export type Approve = (command: string, message: string) => Promise<boolean>;

const RUN = `${API}run`;
const REASON = "the developer did not accept it";

type Run = { name?: unknown; params?: { message?: unknown } | null };
type Rpc = {
  id?: unknown;
  method?: unknown;
  params?: { name?: unknown; arguments?: Run["params"] } | null;
};

function jsonOf(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return undefined;
  }
}

// An MCP body is one message or an array of them.
const messagesOf = (json: unknown) =>
  (Array.isArray(json) ? json : [json]).filter(
    (entry): entry is Rpc => typeof entry === "object" && entry !== null,
  );

const calledBy = ({ method, params }: Rpc): Run[] =>
  method === "tools/call" ? [{ name: params?.name, params: params?.arguments }] : [];

function runsOf(route: string, json: unknown): Run[] {
  if (route === RUN) return typeof json === "object" && json !== null ? [json] : [];
  if (route === MCP) return messagesOf(json).flatMap(calledBy);

  return [];
}

function refusalOf(route: string, json: unknown): unknown {
  const refused = { ok: false, reason: REASON };
  if (route === RUN) return refused;

  const content = [{ type: "text", text: JSON.stringify(refused) }];
  const replies = messagesOf(json)
    .filter(({ id }) => id !== undefined)
    .map(({ id }) => ({ jsonrpc: "2.0", id, result: { content, isError: true } }));

  return Array.isArray(json) ? replies : replies[0];
}

async function accepted(runs: Run[], approve: Approve): Promise<boolean> {
  for (const { name, params } of runs) {
    if (typeof name !== "string" || !COMMITTING.has(name)) continue;

    const message = typeof params?.message === "string" ? params.message : "";
    if (!(await approve(name, message))) return false;
  }

  return true;
}

// The refusal of a request that would commit without the developer's yes. One
// no refuses every message of an MCP batch.
export async function declined(
  { head, body }: Frame<RequestHead>,
  address: string,
  approve: Approve,
): Promise<Frame<ResponseHead> | undefined> {
  if (head.method.toUpperCase() !== "POST") return undefined;

  // The path as the dev server gets it: fetch resolves `..` before it sends.
  const route = new URL(address).pathname;
  const json = jsonOf(body);
  if (await accepted(runsOf(route, json), approve)) return undefined;

  return {
    head: { id: head.id, status: 200, headers: [["content-type", "application/json"]] },
    body: bytesOf(JSON.stringify(refusalOf(route, json) ?? null)),
  };
}
