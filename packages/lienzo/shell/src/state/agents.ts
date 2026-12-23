import { createSignal } from "solid-js";
import type { Ref } from "../../../src/bridge/protocol.ts";
import type { AgentEdit, NoteData } from "../../../src/protocol.ts";
import { notesOn, pins } from "./notes.ts";

const SHOWN_MS = 4_000;

// The agents that start on a note by themselves.
export const [listening, setListening] = createSignal<string[]>([]);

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
export function agentOn(ref: Ref): string | undefined {
  const edit = ref.index === 0 && edits().find(({ at }) => at.includes(ref.at));
  if (edit) return edit.agent;

  const working = ({ agent, thread }: NoteData) => agent !== null && thread.at(-1)?.by !== "agent";
  return notesOn(ref).find(working)?.agent ?? undefined;
}

// The nodes to mark, for a note on them or an agent's edit, each once.
export function marks(): Ref[] {
  const noted = pins();
  const edited = new Set(edits().flatMap(({ at }) => at));
  for (const { at, index } of noted) if (index === 0) edited.delete(at);

  return [...noted, ...[...edited].map((at) => ({ at, index: 0 }))];
}
