import type { IncomingMessage } from "node:http";
import { nameOf } from "../client/agent.ts";
import { ACTOR, AGENT, BY_LINK, GUEST, NOTE, WHO, type Person } from "../protocol.ts";

// Who sent a request. What the server allows and what it records are both read
// from this, so that no two places answer it differently.
export type Caller = {
  // The agent's name, and undefined for a person.
  agent?: string;

  // The note lienzo started the agent on. An agent that a person runs has none,
  // and a guest's agent is not believed.
  note?: number;

  // The person's GitHub login, which the edge verified.
  login?: string;

  // Someone the developer did not name: a share relayed the request, or the
  // edge let them in by a link alone.
  isGuest: boolean;
};

function decoded(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}

export function callerOf({ headers }: IncomingMessage): Caller {
  const who = String(headers[WHO] ?? "");
  const login = who.startsWith("@") ? who.slice(1) : undefined;
  const isGuest = headers[GUEST] !== undefined || who === BY_LINK;
  if (headers[ACTOR] !== "agent") return { login, isGuest };

  const agent = nameOf(decoded(String(headers[AGENT] ?? "")));
  const note = Number(headers[NOTE]);

  return { agent, login, isGuest, note: !isGuest && Number.isInteger(note) ? note : undefined };
}

// Whoever runs lienzo: an agent runs on their machine and account, so only they
// start one.
export const isDeveloper = ({ agent, isGuest }: Caller) => agent === undefined && !isGuest;

// What is known of the person besides what they say of themselves.
export function vouchedFor({ login, isGuest }: Caller): Partial<Pick<Person, "name" | "guest">> {
  if (login !== undefined) return { name: login };

  return isGuest ? { guest: true } : {};
}
