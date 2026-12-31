import type { IncomingMessage } from "node:http";
import { idOf } from "../project/address.ts";
import { perFile } from "../project/history.ts";
import type { Change, Project } from "../project/project.ts";
import {
  ACTOR,
  AGENT,
  BY_LINK,
  GUEST,
  NOTE,
  WHO,
  type AgentEdit,
  type Person,
} from "../protocol.ts";
import { fileOf } from "../source/location.ts";

const UNNAMED = "Agent";
const LONGEST = 40;

const nameOf = (text: string | undefined) => text?.trim().slice(0, LONGEST) || UNNAMED;

// The headers that say an agent sends a command, which one, and the note it was
// started on. A header holds ASCII only.
export const agentHeaders = (agent: string, note?: string): Record<string, string> => ({
  [ACTOR]: "agent",
  [AGENT]: encodeURIComponent(agent),
  ...(note === undefined ? {} : { [NOTE]: note }),
});

function decoded(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}

// The agent that sent a command, or undefined for a person.
export function agentOf({ headers }: IncomingMessage): string | undefined {
  if (headers[ACTOR] !== "agent") return undefined;

  return nameOf(decoded(String(headers[AGENT] ?? "")));
}

// Whether a share relayed the request, for a guest.
export const isGuest = ({ headers }: IncomingMessage) => headers[GUEST] !== undefined;

// The GitHub login of the person who sent it, which the edge verified.
export function accountOf({ headers }: IncomingMessage): string | undefined {
  const who = String(headers[WHO] ?? "");

  return who.startsWith("@") ? who.slice(1) : undefined;
}

// What is known of the person besides what they say of themselves.
export function vouchedFor(request: IncomingMessage): Partial<Pick<Person, "name" | "guest">> {
  const name = accountOf(request);
  if (name !== undefined) return { name };

  return request.headers[WHO] === BY_LINK || isGuest(request) ? { guest: true } : {};
}

// The note that lienzo started the agent on, or undefined for a person, a guest
// and an agent that a person runs.
export function noteOf(request: IncomingMessage): number | undefined {
  if (agentOf(request) === undefined || isGuest(request)) return undefined;
  const note = Number(request.headers[NOTE]);

  return Number.isInteger(note) ? note : undefined;
}

// Over HTTP each call has its own MCP server, which never hears the client's
// name, so the product in the user agent stands for it.
export const clientOf = ({ headers }: IncomingMessage) =>
  nameOf(headers["user-agent"]?.split(/[/\s]/)[0]);

export const agentNamed = (client: { name: string; title?: string } | undefined) =>
  nameOf(client?.title ?? client?.name);

function namedIn(params: Record<string, string>): string[] {
  if (params.at !== undefined) return [params.at];
  if (params.calls === undefined) return [];

  const calls = JSON.parse(params.calls) as { params: Record<string, string> }[];
  return calls.flatMap((call) => call.params.at ?? []);
}

// The ids of the elements a command was about. A command that places or removes
// one says which. Any other names them in its parameters, as places in the text
// it started from.
export function editOf(
  project: Project,
  agent: string,
  params: Record<string, string>,
  changes: Change[],
): AgentEdit {
  const placed = changes.flatMap(({ at }) => at?.after ?? []);
  const texts = new Map(perFile(changes).map(({ file, before }) => [file, before]));

  const named = namedIn(params).flatMap((at) => {
    const text = texts.get(fileOf(at));
    if (text === undefined) return [];

    // A later call of a transaction can name a place that only an earlier one
    // made.
    try {
      return [idOf(project, at, text)];
    } catch {
      return [];
    }
  });

  return { agent, at: [...new Set(placed.length > 0 ? placed : named)] };
}
