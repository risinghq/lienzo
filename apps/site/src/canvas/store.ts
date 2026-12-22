import { withClass } from "./classes.ts";
import { nodesOf, type Doc } from "./doc.ts";

export type Author = "canvas" | "agent";

export type State = {
  classes: Readonly<Record<string, string[]>>;
  tokens: Readonly<Record<string, string>>;
};

export type Entry = { by: Author; label: string; before: State };

export type Store = {
  doc: Doc;
  readonly state: State;
  readonly written: State;
  readonly history: readonly Entry[];
  setClass(id: string, className: string, by: Author): void;
  setToken(name: string, value: string, by: Author): void;
  // Shows a class in the frames before it is written, as a drag does.
  preview(id: string, className: string): void;
  cancel(): void;
  undo(): void;
  subscribe(listener: () => void): void;
};

export function createStore(doc: Doc): Store {
  let written: State = {
    classes: Object.fromEntries(nodesOf(doc.root).map((node) => [node.id, node.classes])),
    tokens: doc.tokens,
  };
  let shown = written;
  const history: Entry[] = [];
  const listeners: (() => void)[] = [];

  const changed = () => {
    for (const listener of listeners) listener();
  };
  const write = (next: State, by: Author, label: string) => {
    history.push({ by, label, before: written });
    written = shown = next;
    changed();
  };
  const classed = (id: string, className: string): State => ({
    ...written,
    classes: { ...written.classes, [id]: withClass(written.classes[id]!, className) },
  });

  return {
    doc,
    get state() {
      return shown;
    },
    get written() {
      return written;
    },
    history,
    setClass(id, className, by) {
      if (written.classes[id]!.includes(className)) return this.cancel();
      write(classed(id, className), by, className);
    },
    setToken(name, value, by) {
      if (written.tokens[name] === value) return;
      write({ ...written, tokens: { ...written.tokens, [name]: value } }, by, name);
    },
    preview(id, className) {
      shown = classed(id, className);
      changed();
    },
    cancel() {
      if (shown === written) return;
      shown = written;
      changed();
    },
    undo() {
      const last = history.pop();
      if (!last) return;
      written = shown = last.before;
      changed();
    },
    subscribe(listener) {
      listeners.push(listener);
    },
  };
}
