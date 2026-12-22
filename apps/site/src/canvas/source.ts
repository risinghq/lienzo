import type { Doc, Node } from "./doc.ts";
import type { State, Store } from "./store.ts";

type Line = { file: string; indent: number; node?: string; token?: string; code: string };

const THEME = "src/theme.css";

function opening(node: Node, classes: string[]): string {
  const named = node.computed ? `className={${node.computed}}` : `className="${classes.join(" ")}"`;
  const source = node.field === "src" ? " src={print.src}" : "";
  const image = node.src ? ` src={${node.id}}` : source;

  return `<${node.tag} ${named}${image}`;
}

function linesOf(node: Node, state: State, file: string, indent: number, item = ""): Line[] {
  const line = (code: string, id?: string, at = indent): Line => ({
    file,
    indent: at,
    node: id,
    code,
  });
  const open = opening(node, state.classes[node.id]!);
  if (node.tag === "img") return [line(`${open} />`, node.id)];

  const inner = node.each?.as ?? item;
  const text = node.field ? `{${inner}.${node.field}}` : node.text;
  if (text !== undefined) {
    return [
      line(`${open}>`, node.id),
      line(text, node.id, indent + 1),
      line(`</${node.tag}>`, node.id),
    ];
  }

  const own = [
    line(`${open}>`, node.id),
    ...(node.children ?? []).flatMap((child) => linesOf(child, state, file, indent + 1, inner)),
    line(`</${node.tag}>`, node.id),
  ];
  if (!node.each) return own;

  return [
    line(`{${node.each.list}.map((${node.each.as}) => (`),
    ...own.map((each) => ({ ...each, indent: each.indent + 1 })),
    line("))}"),
  ];
}

export function sourceOf(doc: Doc, state: State): Line[] {
  return [
    ...Object.entries(state.tokens).map(([token, value]) => ({
      file: THEME,
      indent: 1,
      token,
      code: `${token}: ${value};`,
    })),
    { file: doc.file, indent: 0, code: `export const ${doc.name} = () => (` },
    ...linesOf(doc.root, state, doc.file, 1),
    { file: doc.file, indent: 0, code: ");" },
  ];
}

export function placeOf(doc: Doc, state: State, id: string): string {
  const lines = sourceOf(doc, state).filter(({ file }) => file === doc.file);
  const at = lines.findIndex(({ node }) => node === id);

  return `${doc.file}:${at + 1}:${lines[at]!.indent * 2 + 1}`;
}

function paint(code: string): (HTMLElement | string)[] {
  return code.split(/("[^"]*"|#[0-9a-f]{6})/g).map((part) => {
    if (!/^["#]/.test(part)) return part;
    const value = document.createElement("span");
    value.className = "code-value";
    value.textContent = part;
    return value;
  });
}

export type Source = { root: HTMLElement; select(id: string | undefined): void };

export function createSource(
  store: Store,
  { theme = true, onSelect }: { theme?: boolean; onSelect?: (id: string) => void } = {},
): Source {
  const root = document.createElement("div");
  root.className = "source";
  // The panel scrolls, so the keyboard has to reach it.
  root.tabIndex = 0;
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", "Source files");

  const original = sourceOf(store.doc, store.written);
  let selected: string | undefined;
  let last = original.map(({ code }) => code);

  const rows = original.map((line, index) => {
    if (!theme && line.file === THEME) return;
    if (line.file !== original[index - 1]?.file) {
      const file = document.createElement("p");
      file.className = "source-file";
      file.textContent = line.file;
      root.append(file);
    }
    const row = document.createElement("div");
    row.className = "source-line";
    row.style.setProperty("--indent", String(line.indent));
    row.append(...paint(line.code));
    if (line.node && onSelect) row.addEventListener("click", () => onSelect(line.node!));
    root.append(row);

    return row;
  });

  const show = (row: HTMLElement) => {
    const top = row.offsetTop - root.clientHeight / 3;
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.scrollTo({ top, behavior: smooth ? "smooth" : "instant" });
  };

  store.subscribe(() => {
    const next = sourceOf(store.doc, store.written);
    next.forEach(({ code }, index) => {
      const row = rows[index];
      if (!row || code === last[index]) return;
      row.replaceChildren(...paint(code));
      row.classList.toggle("is-changed", code !== original[index]!.code);
      row.classList.remove("is-written");
      // Reading a layout value restarts the highlight when the line changes twice.
      void row.offsetWidth;
      row.classList.add("is-written");
      show(row);
    });
    last = next.map(({ code }) => code);
  });

  return {
    root,
    select(id) {
      if (id === selected) return;
      selected = id;
      let first: HTMLElement | undefined;
      rows.forEach((row, index) => {
        const isOwn = id !== undefined && original[index]!.node === id;
        row?.classList.toggle("is-selected", isOwn);
        if (isOwn) first ??= row;
      });
      if (first) show(first);
    },
  };
}
