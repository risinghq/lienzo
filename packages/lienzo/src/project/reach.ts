// What undo and redo reach, worked out from the log alone. A server that starts
// reads the log again and stands where the last one stopped.
import type { Entry, Touch } from "./log.ts";

type Edit = Entry & { kind: "edit" | "flip" };
type CanvasEdit = Entry & { kind: "canvas" };
export type Undoable = Edit | CanvasEdit;

export const isEdit = (entry: Entry): entry is Edit =>
  entry.kind === "edit" || entry.kind === "flip";

export const reversed = (touched: Touch[]): Touch[] =>
  touched.map(({ from, to, ...rest }) => ({ ...rest, from: to, to: from }));

// A canvas step belongs to one browser, and what happens to the source leaves
// it where it is.
const isCanvas = (entry: Undoable): entry is CanvasEdit => entry.kind === "canvas";

export function reach() {
  const edits = new Map<number, Edit>();
  const undoneIds = new Set<number>();
  let done: Undoable[] = [];
  let undone: Undoable[] = [];

  function follow(entry: Entry) {
    if (isEdit(entry)) edits.set(entry.id, entry);

    switch (entry.kind) {
      case "canvas":
        done.push(entry);
        // Only this canvas's redo dies: a source step's or another canvas's
        // stays reachable.
        undone = undone.filter((one) => !isCanvas(one) || one.canvas !== entry.canvas);
        break;

      case "edit":
        if (entry.touched.length === 0) break;
        done.push(entry);
        undone = undone.filter(isCanvas);
        break;

      case "flip": {
        // The agent's edits to these files hold texts that are no longer theirs.
        const files = new Set(entry.touched.map(({ file }) => file));
        done = done.filter(
          (one) =>
            isCanvas(one) ||
            one.by === "human" ||
            one.time < entry.since ||
            !one.touched.some(({ file }) => files.has(file)),
        );
        undone = undone.filter(isCanvas);
        break;
      }

      case "undo":
        undone.push(...done.filter(({ id }) => id === entry.of));
        done = done.filter(({ id }) => id !== entry.of);
        undoneIds.add(entry.of);
        break;

      case "redo":
        done.push(...undone.filter(({ id }) => id === entry.of));
        undone = undone.filter(({ id }) => id !== entry.of);
        undoneIds.delete(entry.of);
        break;

      case "cleared":
        done = done.filter(isCanvas);
        undone = undone.filter(isCanvas);
        break;
    }
  }

  // What a step did to the files. An undo did the reverse of the edit it names,
  // which may be older than the log.
  function touchedBy(entry: Entry): Touch[] {
    if (isEdit(entry)) return entry.touched;
    if (entry.kind !== "undo" && entry.kind !== "redo") return [];
    const touched = edits.get(entry.of)?.touched ?? [];

    return entry.kind === "undo" ? reversed(touched) : touched;
  }

  const lastFor = (entries: Undoable[], canvas?: string) =>
    entries.findLast((entry) => !isCanvas(entry) || entry.canvas === canvas);

  return {
    follow,
    touchedBy,
    toUndo: (canvas?: string) => lastFor(done, canvas),
    toRedo: (canvas?: string) => lastFor(undone, canvas),
    isUndone: (id: number) => undoneIds.has(id),
  };
}
