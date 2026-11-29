import type { Attrs, Batch, Child, Op, Packet, Snapshot, Tree } from "./wire.ts";

const SKIPPED = new Set([
  "script",
  "noscript",
  "iframe",
  "frame",
  "object",
  "embed",
  "template",
  "base",
]);
const URLS = new Set(["href", "src", "action", "formaction", "xlink:href"]);
const FLUSH_MS = 500;
const HTML = "http://www.w3.org/1999/xhtml";

const ids = new WeakMap<Node, number>();
const sent = new WeakMap<HTMLStyleElement, string>();
let counter = 0;

const idOf = (node: Node) => {
  let id = ids.get(node);
  if (id === undefined) ids.set(node, (id = ++counter));

  return id;
};

function skipped(node: Node): boolean {
  if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.TEXT_NODE) return true;
  if (!(node instanceof Element)) return false;
  if (SKIPPED.has(node.localName)) return true;
  if (node.localName === "meta" && node.hasAttribute("http-equiv")) return true;

  return (
    node.localName === "link" &&
    /preload|prefetch|modulepreload/.test(node.getAttribute("rel") ?? "")
  );
}

function safe(name: string, value: string): boolean {
  if (name.startsWith("on") || name === "srcdoc") return false;

  return !(URLS.has(name) && /^\s*javascript:/i.test(value));
}

function attributeOf(element: Element, name: string): string | null {
  if (element instanceof HTMLInputElement) {
    if (name === "value") return element.type === "password" ? null : element.value;
    if (name === "checked") return element.checked ? "" : null;
  }
  if (element instanceof HTMLOptionElement && name === "selected")
    return element.selected ? "" : null;

  const value = element.getAttribute(name);

  return value === null || safe(name, value) ? value : null;
}

function attributesOf(element: Element): Attrs {
  const names = new Set([...element.getAttributeNames()]);
  if (element instanceof HTMLInputElement) names.add("value").add("checked");
  if (element instanceof HTMLOptionElement) names.add("selected");

  return [...names].flatMap((name) => {
    const value = attributeOf(element, name);

    return value === null ? [] : [[name, value] as [string, string]];
  });
}

function rulesOf(style: HTMLStyleElement): string {
  try {
    return style.sheet ? [...style.sheet.cssRules].map((rule) => rule.cssText).join("\n") : "";
  } catch {
    return style.textContent ?? "";
  }
}

function adoptedRules(): string[] {
  return document.adoptedStyleSheets.map((sheet) =>
    [...sheet.cssRules].map((rule) => rule.cssText).join("\n"),
  );
}

function canvasImage(canvas: HTMLCanvasElement): Attrs {
  const attrs = attributesOf(canvas);
  try {
    attrs.push(["src", canvas.toDataURL()]);
  } catch {}

  return attrs;
}

function tree(node: Node, fresh: Set<Node>): Tree | null {
  if (skipped(node)) return null;
  fresh.add(node);

  if (node instanceof Text) return { i: idOf(node), x: node.data };
  const element = node as Element;

  if (element instanceof HTMLStyleElement) {
    const rules = rulesOf(element);
    sent.set(element, rules);

    return {
      i: idOf(element),
      t: "style",
      a: attributesOf(element),
      c: [{ i: ++counter, x: rules }],
    };
  }

  if (element instanceof HTMLCanvasElement) {
    return { i: idOf(element), t: "img", a: canvasImage(element), c: [] };
  }

  return {
    i: idOf(element),
    t: element.localName,
    ...(element.namespaceURI === HTML ? {} : { n: element.namespaceURI ?? undefined }),
    a: attributesOf(element),
    c: childrenOf(element, fresh).flatMap((child) => ("ref" in child ? [] : [child])),
  };
}

function childrenOf(parent: Node, fresh: Set<Node>): Child[] {
  if (parent instanceof HTMLTextAreaElement) {
    return [{ i: ++counter, x: parent.value }];
  }

  return [...parent.childNodes].flatMap((child): Child[] => {
    if (skipped(child)) return [];
    if (ids.has(child) && !fresh.has(child)) return [{ ref: idOf(child) }];

    const built = tree(child, fresh);

    return built ? [built] : [];
  });
}

export function snapshot(): Snapshot {
  return {
    kind: "snapshot",
    href: location.href,
    root: tree(document.documentElement, new Set())!,
    adopted: adoptedRules(),
  };
}

export function observe(emit: (packet: Packet) => void): () => void {
  const parents = new Set<Node>();
  const attributes = new Map<Element, Set<string>>();
  const texts = new Set<CharacterData>();
  const styles = new Set<HTMLStyleElement>();
  let adopted = "";
  let scheduled = false;

  const dirtyAttribute = (element: Element, name: string) =>
    attributes.set(element, (attributes.get(element) ?? new Set()).add(name));

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(flush);
  };

  function owner(node: Node): HTMLStyleElement | undefined {
    const style = node instanceof HTMLStyleElement ? node : node.parentNode;

    return style instanceof HTMLStyleElement ? style : undefined;
  }

  function record(records: MutationRecord[]) {
    for (const change of records) {
      const style = owner(change.target);
      if (style) styles.add(style);
      else if (change.type === "childList") parents.add(change.target);
      else if (change.type === "characterData") texts.add(change.target as CharacterData);
      else if (change.target instanceof Element)
        dirtyAttribute(change.target, change.attributeName!);
    }
    schedule();
  }

  function input(event: Event) {
    const target = event.target;
    if (target instanceof HTMLTextAreaElement) parents.add(target);
    else if (target instanceof HTMLInputElement) {
      dirtyAttribute(target, "value");
      dirtyAttribute(target, "checked");
      for (const radio of document.querySelectorAll(
        `input[type=radio][name="${CSS.escape(target.name)}"]`,
      )) {
        dirtyAttribute(radio, "checked");
      }
    } else if (target instanceof HTMLSelectElement) {
      for (const option of target.options) dirtyAttribute(option, "selected");
    }
    schedule();
  }

  function sheets() {
    for (const style of document.querySelectorAll("style")) {
      if (ids.has(style) && sent.get(style) !== rulesOf(style)) styles.add(style);
    }
    if (JSON.stringify(adoptedRules()) !== adopted) schedule();
    if (styles.size) schedule();
  }

  function flush() {
    scheduled = false;
    record(observer.takeRecords());

    const fresh = new Set<Node>();
    const ops: Op[] = [];
    const known = (node: Node) => ids.has(node) && !fresh.has(node) && node.isConnected;

    for (const parent of parents) {
      if (known(parent))
        ops.push({ op: "children", i: idOf(parent), list: childrenOf(parent, fresh) });
    }
    for (const style of styles) {
      const rules = rulesOf(style);
      sent.set(style, rules);
      if (known(style)) ops.push({ op: "css", i: idOf(style), x: rules });
    }
    for (const [element, names] of attributes) {
      if (!known(element)) continue;
      for (const name of names) {
        ops.push({ op: "attr", i: idOf(element), name, value: attributeOf(element, name) });
      }
    }
    for (const text of texts) {
      if (known(text)) ops.push({ op: "text", i: idOf(text), x: text.data });
    }

    const rules = adoptedRules();
    if (JSON.stringify(rules) !== adopted) {
      adopted = JSON.stringify(rules);
      ops.push({ op: "adopted", sheets: rules });
    }

    parents.clear();
    attributes.clear();
    texts.clear();
    styles.clear();
    if (ops.length) emit({ kind: "batch", ops } satisfies Batch);
  }

  const first = snapshot();
  adopted = JSON.stringify(first.adopted);
  emit(first);

  const observer = new MutationObserver(record);
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  addEventListener("input", input, true);
  addEventListener("change", input, true);
  const timer = setInterval(sheets, FLUSH_MS);

  return () => {
    observer.disconnect();
    removeEventListener("input", input, true);
    removeEventListener("change", input, true);
    clearInterval(timer);
  };
}
