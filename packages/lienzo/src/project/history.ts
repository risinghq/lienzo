import path from "node:path";
import type { Placed, Result, StepData } from "../protocol.ts";
import { bytesAt, bytesOf, isText, putBytes, textOf } from "./content.ts";
import { digest, ledger } from "./ledger.ts";
import { memoryLog, type Edited, type Entry, type Happened, type Log, type Touch } from "./log.ts";
import type { About, Actor, Change, Project, Session, Worked } from "./project.ts";
import { isEdit, reach, reversed, type Undoable } from "./reach.ts";
import { clipped } from "./title.ts";

type Heard = {
  // The absolute path of each file, once lienzo wrote it.
  written?(file: string): void;
  // The history has a new step.
  grew?(): void;
};

// Where the selection was before an edit and after it, for one that moves it.
type Selected = { before: Placed; after: Placed };

// What a run of changes comes to: one change per file, from its text before
// the first to its text after the last.
export function perFile(changes: Change[]): Change[] {
  const files = new Map<string, Change>();

  for (const change of changes) {
    const { before, bytes } = files.get(change.file) ?? change;
    files.set(change.file, {
      file: change.file,
      before,
      after: change.after,
      ...(bytes && { bytes }),
    });
  }

  return [...files.values()];
}

function selectedIn(changes: Change[]): Selected | undefined {
  const placed = changes.flatMap(({ at }) => at ?? []);
  if (placed.length === 0) return undefined;

  return { before: placing(placed[0]!.before), after: placing(placed.at(-1)!.after) };
}

// The elements as an answer that selects them.
export function placing([first, ...others]: string[]): Placed {
  return { at: first ?? null, ...(others.length > 0 && { with: others }) };
}

// A return to a return names the step they both lead to.
const returnTitle = (title: string) => clipped(`Return: ${title.replace(/^Return: /, "")}`);

// The steps of one project: what was done, how to undo it and how to return to
// any of them. A step is refused over a file that changed since, because
// someone else's edit would be lost. Without a log file, the history ends with
// the process.
export function history(project: Project, log: Log = memoryLog(), heard: Heard = {}) {
  const entries: Entry[] = [];
  const reached = reach();
  const steps = ledger();

  // What a person called the point after a step, by its id.
  const names = new Map<number, string>();

  // The ids of a selection may not outlast the process.
  const selections = new Map<number, Selected>();

  const at = (file: string) => path.join(project.root, file);

  // The ledger compares texts as a plain read of a file gives them.
  function plainDigest(key: string | null, bytes?: true): string | null {
    const raw = bytes && key !== null ? log.textOf(key) : undefined;

    return raw ? digest(textOf(raw)) : key;
  }

  function follow(entry: Entry) {
    entries.push(entry);
    reached.follow(entry);
    if (entry.kind === "name") names.set(entry.of, entry.name);

    const by = isEdit(entry) ? entry.by : "human";
    const passed = (isEdit(entry) && entry.passed) || [];
    for (const { file, from, to, bytes } of [...reached.touchedBy(entry), ...passed]) {
      const digests = { from: plainDigest(from, bytes), to: plainDigest(to, bytes) };
      steps.add({ file, ...digests, by, time: entry.time });
    }
  }

  log.known.forEach(follow);

  // Names texts by their digests, and holds them until the step is kept.
  function texts() {
    const held = new Map<string, Uint8Array>();

    function keyOf(content: Uint8Array | undefined): string | null {
      if (content === undefined) return null;
      const key = digest(content);
      held.set(key, content);

      return key;
    }

    function touch({ file, before, after }: Worked): Touch {
      const isPlain = [before, after].every((content) => !content || isText(content));

      return {
        file,
        from: keyOf(before),
        to: keyOf(after),
        ...(!isPlain && { bytes: true as const }),
      };
    }

    return { held, keyOf, touch };
  }

  function happened(what: Happened, held = new Map<string, Uint8Array>()): Entry {
    const time = Date.now();
    const entry = { ...what, id: log.keep(what, time, held), time };

    follow(entry);
    heard.grew?.();

    return entry;
  }

  function announce(touched: Touch[]) {
    for (const { file, to } of touched) if (to !== null) heard.written?.(at(file));
  }

  async function put({ file, to }: Touch) {
    const content = to === null ? undefined : log.textOf(to);
    if (to !== null && !content) throw new Error(`the history no longer holds ${file} as it was`);

    await putBytes(at(file), content);
  }

  // Every file is checked before any is written, so a refusal leaves the whole
  // edit in place.
  async function write(touched: Touch[]): Promise<Result> {
    for (const { file, from } of touched) {
      const now = await bytesAt(at(file));
      if ((now ? digest(now) : null) === from) continue;

      happened({ kind: "cleared" });
      const reason = `${file} changed outside lienzo, so undo stops here. Return to a step in History instead.`;
      return { ok: false, reason };
    }

    for (const touch of touched) await put(touch);

    return { ok: true, changed: touched.map(({ file }) => file) };
  }

  async function step(
    kind: "undo" | "redo",
    entry: Undoable | undefined,
    select: keyof Selected,
  ): Promise<Result> {
    if (!entry) return { ok: false, reason: `nothing to ${kind}` };

    if (entry.kind === "canvas") {
      const [to, from] = [entry.before, entry.after].map((key) => textOf(log.textOf(key)!));
      const data =
        kind === "undo"
          ? { canvasState: to, canvasFrom: from }
          : { canvasState: from, canvasFrom: to };
      happened({ kind, of: entry.id });

      return { ok: true, changed: [], data };
    }

    const touched = kind === "undo" ? reversed(entry.touched) : entry.touched;
    const result = await write(touched);
    if (!result.ok) return result;
    happened({ kind, of: entry.id });
    announce(touched);

    return { ...result, data: selections.get(entry.id)?.[select] };
  }

  function edited(edit: Omit<Edited, "touched">, changes: Worked[]): Entry | undefined {
    const { held, touch } = texts();
    const touched = changes.map(touch).filter(({ from, to }) => from !== to);
    if (touched.length === 0) return undefined;

    const entry = happened({ kind: "edit", ...edit, touched }, held);
    announce(touched);

    return entry;
  }

  // The text the last step since a time left a file with.
  function lastText(file: string, since: number): Touch | undefined {
    const later = entries.slice(entries.findLastIndex(({ time }) => time < since) + 1);

    return later
      .flatMap((entry) => reached.touchedBy(entry))
      .findLast((touch) => touch.file === file);
  }

  // The files as they were right after a step, for those that a step after it
  // touched. Step 0 is before the first.
  function textsAfter(id: number): Map<string, Touch> {
    const first = new Map<string, Touch>();
    for (const entry of entries) {
      if (entry.id <= id) continue;
      for (const touch of reached.touchedBy(entry)) {
        if (!first.has(touch.file)) first.set(touch.file, touch);
      }
    }

    return first;
  }

  // The files that differ between now and a step, of those a step after it
  // touched. Throws when the log dropped a text it needs.
  async function changedSince(
    id: number,
  ): Promise<{ file: string; then?: Uint8Array; now?: Uint8Array }[]> {
    const changed = [];
    for (const [file, { from }] of textsAfter(id)) {
      const now = await bytesAt(at(file));
      const then = from === null ? undefined : log.textOf(from);
      if (from !== null && !then) throw new Error(`the history no longer holds ${file} as it was`);
      if ((now && digest(now)) !== (then && digest(then))) changed.push({ file, then, now });
    }

    return changed;
  }

  const editAt = (id: number) =>
    entries.find((entry) => entry.id === id && isEdit(entry) && entry.touched.length > 0);

  const session: Session = {
    ledger: steps,

    steps: () =>
      entries.flatMap((entry): StepData[] => {
        if (!isEdit(entry) || entry.touched.length === 0) return [];
        const { id, time, by, agent, title, touched } = entry;
        const name = names.get(id);

        return [
          {
            id,
            time,
            by,
            ...(agent !== undefined && { agent }),
            title,
            ...(name && { name }),
            files: touched.map(({ file }) => file),
            undone: reached.isUndone(id),
          },
        ];
      }),

    textsOf(id) {
      const entry = editAt(id);
      if (!entry || !isEdit(entry)) return undefined;
      const read = (key: string | null) => {
        const content = key === null ? undefined : log.textOf(key);
        return content && textOf(content);
      };

      return entry.touched.map(({ file, from, to, bytes }) => ({
        file,
        before: read(from),
        after: read(to),
        ...(bytes && { bytes }),
      }));
    },

    async since(id) {
      if (!editAt(id) && id !== 0) return undefined;

      return (await changedSince(id)).map(({ file, then, now }) => ({
        file,
        before: then && textOf(then),
        after: now && textOf(now),
        ...(![then, now].every((content) => !content || isText(content)) && {
          bytes: true as const,
        }),
      }));
    },

    name(id, name) {
      if (!editAt(id)) return { ok: false, reason: `there is no step ${id}` };
      if ((names.get(id) ?? "") !== name) happened({ kind: "name", of: id, name });

      return { ok: true, changed: [] };
    },

    async returnTo(id, { by = "human", agent, claim }) {
      const past = editAt(id);
      if (!past && id !== 0) return { ok: false, reason: `there is no step ${id}` };

      const changes = (await changedSince(id)).map(({ file, then, now }) => ({
        file,
        before: now,
        after: then,
      }));

      claim?.(changes.map(({ file }) => file));
      for (const { file, after } of changes) await putBytes(at(file), after);
      const title =
        past && isEdit(past) ? returnTitle(names.get(id) || past.title) : "Return to the start";
      edited({ by, agent, title }, changes);

      return { ok: true, changed: changes.map(({ file }) => file) };
    },

    // Every file is in the ledger from its text at the start of the work to its
    // text now. The step holds only what no step before it did.
    worked(changes, sinceOf, { title, agent }) {
      const { held, touch } = texts();
      const passed = changes.map(touch);
      const touched = passed
        .map((one) => ({ ...one, from: lastText(one.file, sinceOf(one.file))?.to ?? one.from }))
        .filter(({ from, to }) => from !== to);
      if (passed.length === 0) return;

      happened({ kind: "edit", by: "agent", agent, title, touched, passed }, held);
    },

    restored(changes, since, { title, agent }) {
      const { held, touch } = texts();
      const touched = changes.map(touch);

      happened({ kind: "flip", since, by: "agent", agent, title, touched }, held);
      announce(touched);
    },
  };

  return {
    session,

    // The last step, when it is one a person reads in the history.
    newest(): number | undefined {
      const last = entries.findLast(({ kind }) => !["canvas", "cleared", "name"].includes(kind));

      return last && editAt(last.id)?.id;
    },

    recordCanvas(canvas: string, before: string, after: string): Result {
      if (before !== after) {
        const { held, keyOf } = texts();
        const keys = { before: keyOf(bytesOf(before))!, after: keyOf(bytesOf(after))! };
        happened({ kind: "canvas", canvas, ...keys }, held);
      }
      return { ok: true, changed: [] };
    },

    record(changes: Change[], by: Actor = "human", { title, agent }: About = { title: "Edit" }) {
      const files = perFile(changes).map(({ file, before, after, bytes }) => ({
        file,
        before: before === undefined ? undefined : bytesOf(before, bytes),
        after: after === undefined ? undefined : bytesOf(after, bytes),
      }));
      const entry = edited({ by, agent, title }, files);

      const selected = selectedIn(changes);
      if (entry && selected) selections.set(entry.id, selected);
    },

    undo: (canvas?: string) => step("undo", reached.toUndo(canvas), "before"),
    redo: (canvas?: string) => step("redo", reached.toRedo(canvas), "after"),
  };
}

export type History = ReturnType<typeof history>;
