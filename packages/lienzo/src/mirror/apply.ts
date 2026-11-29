import type { Attrs, Child, Op, Packet, Snapshot, Tree } from "./wire.ts";

export const KEEP = "data-lz-keep";
const ADOPTED = "data-lz-adopted";
const XLINK = "http://www.w3.org/1999/xlink";

function setAttribute(element: Element, name: string, value: string) {
  if (name.startsWith("xlink:")) element.setAttributeNS(XLINK, name, value);
  else element.setAttribute(name, value);

  if (element instanceof HTMLInputElement && name === "value") element.value = value;
  if (element instanceof HTMLInputElement && name === "checked") element.checked = true;
  if (element instanceof HTMLOptionElement && name === "selected") element.selected = true;
}

function removeAttribute(element: Element, name: string) {
  element.removeAttribute(name);

  if (element instanceof HTMLInputElement && name === "checked") element.checked = false;
  if (element instanceof HTMLOptionElement && name === "selected") element.selected = false;
}

export class Mirror {
  #nodes = new Map<number, Node>();

  constructor(private readonly page: Document) {}

  apply(packet: Packet): void {
    if (packet.kind === "snapshot") this.#snapshot(packet);
    else for (const op of packet.ops) this.#op(op);
  }

  #snapshot({ root, adopted }: Snapshot) {
    const html = this.page.documentElement;
    this.#nodes.clear();
    this.#nodes.set(root.i, html);

    for (const { name } of [...html.attributes]) html.removeAttribute(name);
    if ("t" in root) {
      this.#attributes(html, root.a);
      for (const part of root.c) this.#part(part);
    }
    this.#adopt(adopted);
  }

  #part(part: Tree) {
    if (!("t" in part)) return;
    const own = part.t === "head" ? this.page.head : part.t === "body" ? this.page.body : undefined;
    if (!own) return;

    this.#nodes.set(part.i, own);
    for (const { name } of [...own.attributes]) own.removeAttribute(name);
    this.#attributes(own, part.a);
    this.#children(own, part.c);
  }

  #attributes(element: Element, attrs: Attrs) {
    for (const [name, value] of attrs) setAttribute(element, name, value);
  }

  #build(tree: Tree): Node {
    if ("x" in tree) {
      const text = this.page.createTextNode(tree.x);
      this.#nodes.set(tree.i, text);

      return text;
    }

    const element = tree.n
      ? this.page.createElementNS(tree.n, tree.t)
      : this.page.createElement(tree.t);
    this.#nodes.set(tree.i, element);
    this.#attributes(element, tree.a);
    element.append(...tree.c.map((child) => this.#build(child)));

    return element;
  }

  #children(parent: Element, list: Child[]) {
    const kept =
      parent === this.page.head ? [...this.page.head.querySelectorAll(`:scope > [${KEEP}]`)] : [];
    const adopted =
      parent === this.page.head
        ? [...this.page.head.querySelectorAll(`:scope > [${ADOPTED}]`)]
        : [];

    parent.replaceChildren(
      ...kept,
      ...list
        .map((child) => ("ref" in child ? this.#nodes.get(child.ref) : this.#build(child)))
        .filter((node) => node !== undefined),
      ...adopted,
    );
  }

  #adopt(sheets: string[]) {
    for (const old of this.page.head.querySelectorAll(`:scope > [${ADOPTED}]`)) old.remove();
    for (const rules of sheets) {
      const style = this.page.createElement("style");
      style.setAttribute(ADOPTED, "");
      style.textContent = rules;
      this.page.head.append(style);
    }
  }

  #op(op: Op) {
    if (op.op === "adopted") return this.#adopt(op.sheets);

    const node = this.#nodes.get(op.i);
    if (!node) return;

    if (op.op === "children") {
      if (node instanceof Element) this.#children(node, op.list);
    } else if (op.op === "text") node.textContent = op.x;
    else if (op.op === "css") node.textContent = op.x;
    else if (node instanceof Element) {
      if (op.value === null) removeAttribute(node, op.name);
      else setAttribute(node, op.name, op.value);
    }
  }
}
