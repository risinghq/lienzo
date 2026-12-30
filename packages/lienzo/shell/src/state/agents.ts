import { createSignal } from "solid-js";
import type { Ref } from "../../../src/bridge/protocol.ts";
import type { AgentEdit, AgentWork, NoteArea, NoteData, Result } from "../../../src/protocol.ts";
import { start, stop } from "../api.ts";
import { notesOn, pins } from "./notes.ts";
import { peopleOn } from "./people.ts";

const SHOWN_MS = 4_000;

// The agents that start on a note by themselves.
const [listening, setListening] = createSignal<string[]>([]);
export { listening };

// What a person asked of the agents and has not happened yet.
type Asked = { what: "start"; name: string } | { what: "stop" };
const [asked, setAsked] = createSignal<Asked>();
const [problem, setProblem] = createSignal<string>();
export { asked, problem };

export function hearListening(names: string[]) {
  setListening(names);
  if (names.length > 0 && asked()?.what === "start") setAsked(undefined);
}

async function answered(request: Promise<Result>): Promise<boolean> {
  const result = await request.catch(() => ({ ok: false as const, reason: "lienzo is offline" }));
  setProblem(result.ok ? undefined : result.reason);

  return result.ok;
}

// An agent that started is ready once it listens, which can be a moment later.
export async function startAgent(name: string) {
  setAsked({ what: "start", name });
  if (!(await answered(start(name)))) setAsked(undefined);
}

export async function stopAgents() {
  setAsked({ what: "stop" });
  await answered(stop());
  setAsked(undefined);
}

const [working, setWorking] = createSignal<AgentWork[]>([]);
export { setWorking };

// What an agent that lienzo started does on a note now.
export const doingOn = (id: number) => working().find(({ note }) => note === id)?.doing;

const [edits, setEdits] = createSignal<AgentEdit[]>([]);

// An agent's next edit can move what its last one was on, so each agent shows
// one.
export function showEdit(edit: AgentEdit) {
  setEdits((shown) => [...shown.filter(({ agent }) => agent !== edit.agent), edit]);
  setTimeout(() => setEdits((shown) => shown.filter((one) => one !== edit)), SHOWN_MS);
}

// The agent at work on a node: it just edited its element, or has a note on it
// and did not reply last, which it does to ask something and wait.
// An edit names no node, so it shows on the first one its element draws.
// `area` is the part of the node that the note is about.
export function agentOn(ref: Ref): { agent: string; doing?: string; area?: NoteArea } | undefined {
  const edit = ref.index === 0 && edits().find(({ at }) => at.includes(ref.at));
  const isAtWork = ({ agent, thread }: NoteData) => agent !== null && thread.at(-1)?.by !== "agent";
  const note = notesOn(ref).find(isAtWork);
  const agent = edit ? edit.agent : note?.agent;
  if (!agent) return undefined;

  return {
    agent,
    doing: note?.agent === agent ? doingOn(note.id) : undefined,
    area: edit ? undefined : note?.area,
  };
}

// The nodes to mark, for a note on them, an agent's edit or a person at them,
// each once.
export function marks(): Ref[] {
  const edited = edits().flatMap(({ at }) => at.map((one) => ({ at: one, index: 0 })));
  const all = [...pins(), ...edited, ...peopleOn()];

  return [...new Map(all.map((ref) => [`${ref.at}#${ref.index}`, ref])).values()];
}
