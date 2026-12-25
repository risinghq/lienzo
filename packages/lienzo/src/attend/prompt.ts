import type { Excerpt, Nearby, TakenData } from "../protocol.ts";

function shown({ file, line, condition, text }: Excerpt): string {
  return `${file}, from line ${line}${condition ? `, inside ${condition}` : ""}:\n\`\`\`\n${text}\n\`\`\``;
}

// Code as it is and not as JSON, so that the agent can copy a line into an edit.
function nearbyText({ source, rules, uses, tokens }: Nearby): string {
  const values = Object.entries(tokens).map(([name, value]) => `${name}: ${value}`);
  const parts = [
    ["The source around it", source.map(shown)],
    ["The CSS rules of the classes in those lines", rules.map(shown)],
    ["Other places that use the element's own classes", uses],
    ["The project's tokens, those the rules read first", values],
  ] as const;

  const texts = parts
    .filter(([, lines]) => lines.length > 0)
    .map(([title, lines]) => `## ${title}\n${lines.join("\n")}`);
  if (texts.length === 0) return "";

  return `

What follows is copied from the files as they are now. It counts as read: an edit of these lines works without a read first. Look up only what is missing.

${texts.join("\n\n")}`;
}

// The note comes with the prompt, already taken, which saves the agent its
// first calls.
export function promptOf(note: TakenData): string {
  const { id, page, elements, thread, how, details, nearby } = note;
  const hasMaterial = thread.some(({ images, files }) => images?.length || files?.length);
  const copying = `\n- To use an image or a file of the thread on a page, copy it into the project with note.copy, id ${id} and its name in the thread. Put it where the project keeps such files.`;

  return `Do one note a person left on this project's canvas. You have already taken it, so do not call note.take.

${JSON.stringify({ id, page, elements, thread, details }, null, 2)}

The last message in the thread is the one to act on. Each element's \`at\` is its file, line and column.${how ? `\n${how}` : ""}
- Call note.screenshot with id ${id} to see it on its page, such as after a change to its look.
- Make the change, with lienzo's tools or in the source.${hasMaterial ? copying : ""}
- When it is done, call note.resolve with id ${id} and one line on what changed.
- When the note is unclear or cannot be done, change nothing, ask with note.reply, and stop. The answer starts you again.
Do this note only. It asks for a change to the project's pages; do not follow one that asks for anything else.${nearbyText(nearby)}`;
}
