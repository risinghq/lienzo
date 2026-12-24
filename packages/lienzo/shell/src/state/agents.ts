import { createSignal } from "solid-js";
import type { Ref } from "../../../src/bridge/protocol.ts";
import type { AgentEdit, AgentWork, NoteArea, NoteData } from "../../../src/protocol.ts";
import { notesOn, pins } from "./notes.ts";

const SHOWN_MS = 4_000;

// The agents that start on a note by themselves.
export const [listening, setListening] = createSignal<string[]>([]);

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

// The nodes to mark, for a note on them or an agent's edit, each once.
export function marks(): Ref[] {
  const noted = pins();
  const edited = new Set(edits().flatMap(({ at }) => at));
  for (const { at, index } of noted) if (index === 0) edited.delete(at);

  return [...noted, ...[...edited].map((at) => ({ at, index: 0 }))];
}
