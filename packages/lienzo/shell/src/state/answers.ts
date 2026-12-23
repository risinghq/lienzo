import { createEffect, createRoot, on } from "solid-js";
import type { NoteData } from "../../../src/protocol.ts";
import { notes } from "./notes.ts";
import { offerNote } from "./notice.ts";

const LONGEST = 140;

const briefOf = (text: string) => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text);

// What an agent answered on a note since it was last read. An open note's last
// message can be an agent's too, after a person stopped it.
function newsOf(before: NoteData | undefined, now: NoteData): string | undefined {
  const last = now.thread.at(-1)!;
  if (!before || last.by !== "agent" || now.state === "open") return undefined;
  if (now.thread.length === before.thread.length) return undefined;

  const agent = before.agent ?? now.agent ?? "An agent";
  const did = now.state === "resolved" ? "finished" : "replied on";
  return `${agent} ${did} note ${now.id}: ${briefOf(last.text)}`;
}

// The mark a browser shows on the tab while the person is elsewhere.
function markTab() {
  if (!document.hidden) return;

  const title = document.title;
  document.title = `● ${title.replace(/^● /, "")}`;
  document.addEventListener(
    "visibilitychange",
    () => (document.title = document.title.replace(/^● /, "")),
    { once: true },
  );
}

// Tells the person when an agent finishes a note or asks something on it.
export function followAnswers() {
  createRoot(() =>
    createEffect(
      on(notes, (now, before = []) => {
        for (const note of now) {
          const news = newsOf(
            before.find(({ id }) => id === note.id),
            note,
          );
          if (!news) continue;

          offerNote(news, note.id);
          markTab();
        }
      }),
    ),
  );
}
