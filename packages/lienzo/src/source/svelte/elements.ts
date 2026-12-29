import { parse as parseSvelte } from "svelte/compiler";
import { defaultImportsOf, isNode, memberOf, walk, type Node } from "../estree.ts";
import type { Attribute, Element, StyleBlock } from "../language.ts";
import { namesIn } from "../names.ts";
import { isBlank, keysRead, stringsIn, stringsOf, type Named, type Piece } from "../pieces.ts";
import { keyOf } from "../literal.ts";
import type { Region } from "../region.ts";
import { boundBy, boundUnder, declaredBy, givenBy } from "../scope.ts";
import type { Script, Single } from "../single.ts";
import { svelteSignature } from "./signature.ts";

// The style blocks `preprocess` in svelte/compiler hands a style
// preprocessor, with the same expression.
const STYLE =
  /<!--[^]*?-->|<style((?:\s+[^=>'"/\s]+=(?:"[^"]*"|'[^']*'|[^>\s]+)|\s+[^=>'"/\s]+)*\s*)(?:\/>|>([\S\s]*?)<\/style>)/g;

const CLOSE_STYLE = "</style>";

// Tags the compiler takes out of the page, or keeps as they are.
const UNDRAWN = new Set(["script", "style"]);

// `parse` reads a style as CSS and fails on Sass or Less, which a preprocessor
// turns into CSS later. No element lives in a style, so its text becomes
// spaces and every offset stays.
function blankStyles(source: string): string {
  return source.replace(STYLE, (block, _attributes, content?: string) => {
    if (!content) return block;

    const head = block.slice(0, block.length - CLOSE_STYLE.length - content.length);
    return head + content.replace(/[^\n]/g, " ") + CLOSE_STYLE;
  });
}

type Root = {
  fragment: Node;
  instance?: { content: Node; attributes: Node[] } | null;
  module?: { content: Node; attributes: Node[] } | null;
  css?: { attributes: Node[]; content: { start: number; end: number } } | null;
};

function parse(source: string): Root {
  return parseSvelte(blankStyles(source), { modern: true }) as unknown as Root;
}

// The offset after the `>` that ends the opening tag. Only spaces and a `/`
// sit between the last attribute and it.
function openingEnd(source: string, nameEnd: number, parts: Node[]): number {
  const last = Math.max(nameEnd, ...parts.map((part) => part.end));

  return source.indexOf(">", last) + 1;
}

// The offset of the closing tag, when the element has one. A void element and
// one the parser closed for its parent have none.
function closingStart(source: string, node: Node, name: string): number | undefined {
  const closing = `</${name}>`;

  return source.endsWith(closing, node.end) ? node.end - closing.length : undefined;
}

function attribute(source: string, node: Node): Attribute | undefined {
  if (node.type !== "Attribute") return undefined;

  const name = node.name as string;
  const whole = { name, start: node.start, end: node.end };
  const value = node.value;
  if (value === true) return whole;

  let start = source.indexOf("=", node.start + name.length) + 1;
  while (/\s/.test(source[start] ?? "")) start++;

  const parts = (Array.isArray(value) ? value : [value]) as Node[];
  const stated = parts.every((part) => part.type === "Text");
  const literal = stated ? parts.map((part) => part.data as string).join("") : undefined;

  const single = isNode(value) && value.type === "ExpressionTag" && isNode(value.expression);
  const member = single ? memberOf(value.expression as Node) : undefined;

  return { ...whole, value: { start, end: node.end, literal, member } };
}

// The parser gives a component's name as text.
function readsOf(node: Node): Set<string> {
  const names = namesIn([node]);
  walk(node, (each) => {
    if (each.type === "Component") names.add((each.name as string).split(".")[0]!);
  });

  return names;
}

const isFragment = (node: Node) => node.type === "Fragment";

// What a block names in its tags and in the `{@const}` of its branches. The
// parser gives the index of `{#each}` and the name of a `let:` as text.
function blockNames(block: Node): Set<string> {
  const constants = Object.values(block)
    .filter((value) => isNode(value) && isFragment(value))
    .flatMap((branch) => (branch as Node & { nodes: Node[] }).nodes)
    .filter((node) => node.type === "ConstTag");
  const names = namesIn([block], isFragment).union(namesIn(constants));

  if (typeof block.index === "string") names.add(block.index);
  for (const part of (block.attributes ?? []) as Node[]) {
    if (part.type === "LetDirective") names.add(part.name as string);
  }

  return names;
}

const listOf = (value: unknown) => (Array.isArray(value) ? value.filter(isNode) : []);

// What the nodes of a branch declare among themselves.
const declaredAmong = (fragment: Node) =>
  listOf(fragment.nodes).flatMap((node) => {
    if (node.type === "SnippetBlock") return boundBy(node.expression);

    return node.type === "ConstTag" ? declaredBy(node.declaration as Node) : [];
  });

function letNames(directive: Node): string[] {
  const { name, expression } = directive;

  return isNode(expression) ? [...namesIn([expression])] : [name as string];
}

// The names a node gives the markup inside it. The parser holds what `{#each}`,
// `{#await}` and `{#snippet}` bind under different keys.
function givenIn(node: Node): string[] {
  const patterns = [node.context, node.value, node.error, ...listOf(node.parameters)];
  const lets = listOf(node.attributes).filter((part) => part.type === "LetDirective");
  const branches = Object.values(node).filter((value) => isNode(value) && isFragment(value));

  return [
    ...(node.type.endsWith("Block") ? patterns.flatMap(boundBy) : []),
    ...(typeof node.index === "string" ? [node.index] : []),
    ...lets.flatMap(letNames),
    ...(branches as Node[]).flatMap(declaredAmong),
  ];
}

// A block's branches, and what a component gives a value with `let:`, are
// regions of their own.
const startsRegion = (node: Node) =>
  !isElement(node) || (node.attributes as Node[]).some((part) => part.type === "LetDirective");

type Texts = { pieces: Piece[]; expressions: Node[] };

// The text of a list of nodes, that of the blocks among them included.
function textsOf(nodes: Node[]): Texts {
  const pieces: Piece[] = [];
  const expressions: Node[] = [];

  for (const node of nodes) {
    if (node.type === "Text") {
      const { start, end } = node;
      const value = node.raw as string;
      if (!isBlank(value)) pieces.push({ start, end, value, form: "markup" });
    } else if (node.type === "ExpressionTag") {
      expressions.push(node.expression as Node);
      pieces.push(...stringsOf(node.expression as Node));
    } else if (!isElement(node)) {
      for (const branch of Object.values(node)) {
        if (!isNode(branch) || !isFragment(branch)) continue;
        const held = textsOf(branch.nodes as Node[]);
        pieces.push(...held.pieces);
        expressions.push(...held.expressions);
      }
    }
  }

  return { pieces, expressions };
}

function element(
  source: string,
  node: Node,
  place: { container?: number; region?: Region; inside?: Region },
): Element {
  const name = node.name as string;
  const nameEnd = node.start + 1 + name.length;
  const parts = node.attributes as Node[];

  const fragment = node.fragment as { nodes: Node[] } | undefined;
  const children = fragment?.nodes ?? [];
  const closing = closingStart(source, node, name);
  const onlyText = closing !== undefined && children.every((child) => child.type === "Text");
  const texts = textsOf(children);

  return {
    name,
    start: node.start,
    nameEnd,
    end: node.end,
    ...place,
    reads: () => readsOf(node),
    binds: () => boundUnder(node, (each) => [...givenBy(each), ...givenIn(each)]),
    host: node.type === "RegularElement" && !UNDRAWN.has(name),
    attributes: parts.flatMap((part) => attribute(source, part) ?? []),
    spread: parts.some((part) => part.type === "SpreadAttribute"),
    text: onlyText ? { start: openingEnd(source, nameEnd, parts), end: closing } : undefined,
    pieces: texts.pieces,
    keys: () => new Set(texts.expressions.flatMap(keysRead)),
  };
}

function isElement(node: Node): boolean {
  return typeof node.name === "string" && Array.isArray(node.attributes);
}

// Every element, component and `<svelte:...>` tag of the markup, in source
// order. Throws on a syntax error.
export function elements(_file: string, source: string): Element[] {
  const found: Element[] = [];
  const containers = new Map<Node, number>();
  let lists = 0;

  // A fragment is every list of siblings: the markup's top level, an
  // element's children and each branch of a block.
  function visit(node: Node, region?: Region) {
    if (isFragment(node)) {
      const list = lists++;
      for (const child of node.nodes as Node[]) containers.set(child, list);
    }

    const holds = !isFragment(node) && startsRegion(node);
    const inside = holds
      ? { within: region, names: () => blockNames(node), binds: () => new Set(givenIn(node)) }
      : region;
    if (isElement(node)) {
      found.push(element(source, node, { container: containers.get(node), region, inside }));
    }
    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (isNode(child)) visit(child, isFragment(child) ? inside : region);
      }
    }
  }
  const { fragment } = parse(source);
  const top = { names: () => new Set<string>(), binds: () => new Set(declaredAmong(fragment)) };
  visit(fragment, top);

  return found;
}

// The default imports of the instance script and the module script, which
// the markup both sees.
export function defaultImports(_file: string, source: string): Map<string, string> {
  const { instance, module } = parse(source);
  const found = new Map<string, string>();

  if (module) defaultImportsOf(module.content, found);
  if (instance) defaultImportsOf(instance.content, found);

  return found;
}

export function strings(_file: string, source: string): Named[] {
  const { instance, module } = parse(source);

  return [module, instance].flatMap((script) => (script ? stringsIn(script.content) : []));
}

const isDefaultSlot = (node: Node) =>
  node.type === "SlotElement" &&
  !(node.attributes as Node[]).some((part) => part.name === "name") &&
  (node.fragment as Node & { nodes: Node[] }).nodes.every(
    (child) => child.type === "Text" && isBlank(child.raw as string),
  );

const readsChildren = (program: Node) =>
  ((svelteSignature(program).pattern?.properties ?? []) as Node[]).some(
    (property) => keyOf(property) === "children",
  );

export function single(_file: string, source: string): Single {
  const { fragment, instance, module } = parse(source);
  const scripts: Script[] = [];

  // Markup sees the names of both. The last one takes a new import.
  for (const script of [module, instance]) {
    if (!script) continue;
    const { start, end } = script.content;
    const lang = script.attributes.find((one) => one.type === "Attribute" && one.name === "lang");
    scripts.push({ start, end, lang: lang && written(source, lang), registers: true });
  }

  const tags: string[] = [];
  let text = instance !== undefined && instance !== null && readsChildren(instance.content);
  walk(fragment, (node) => {
    if (node.type === "Component") tags.push(node.name as string);
    text ||= isDefaultSlot(node);
  });

  return { scripts, signature: svelteSignature, text, body: "children", tags };
}

// The value of an attribute as the source writes it, without quotes.
function written(source: string, node: Node): string {
  const value = node.value as true | Node | Node[];
  if (value === true) return "";

  const parts = Array.isArray(value) ? value : [value];
  return source.slice(parts[0]!.start, parts.at(-1)!.end);
}

// The top-level `<style>`, which the compiler scopes to the component. A
// `<style>` inside an element is markup the page gets as written.
export function styles(_file: string, source: string): StyleBlock[] {
  const css = parse(source).css;
  if (!css) return [];

  const { start, end } = css.content;
  const lang = css.attributes.find((node) => node.type === "Attribute" && node.name === "lang");

  return [{ start, css: source.slice(start, end), lang: lang && written(source, lang) }];
}
