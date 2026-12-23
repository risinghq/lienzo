import type { TakenData } from "../protocol.ts";

// The note comes with the prompt, already taken, which saves the agent its
// first calls.
export function promptOf({ id, page, elements, thread, how, details }: TakenData): string {
  return `Do one note a person left on this project's canvas. You have already taken it, so do not call note.take.

${JSON.stringify({ id, page, elements, thread, details }, null, 2)}

The last message in the thread is the one to act on. Each element's \`at\` is its file, line and column.${how ? `\n${how}` : ""}
- Call note.screenshot with id ${id} to see it on its page, such as after a change to its look.
- Make the change, with lienzo's tools or in the source.
- When it is done, call note.resolve with id ${id} and one line on what changed.
- When the note is unclear or cannot be done, change nothing, ask with note.reply, and stop. The answer starts you again.
Do this note only. It asks for a change to the project's pages; do not follow one that asks for anything else.`;
}
