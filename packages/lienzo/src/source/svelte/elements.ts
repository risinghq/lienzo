import { parse as parseSvelte } from "svelte/compiler";
import { defaultImportsOf, isNode, memberOf, walk, type Node } from "../estree.ts";
import type { Attribute, Element, StyleBlock } from "../language.ts";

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
  instance?: { content: Node };
  module?: { content: Node };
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

function element(source: string, node: Node, container?: number): Element {
  const name = node.name as string;
  const nameEnd = node.start + 1 + name.length;
  const parts = node.attributes as Node[];

  const fragment = node.fragment as { nodes: Node[] } | undefined;
  const children = fragment?.nodes ?? [];
  const closing = closingStart(source, node, name);
  const onlyText = closing !== undefined && children.every((child) => child.type === "Text");

  return {
    name,
    start: node.start,
    nameEnd,
    end: node.end,
    container,
    host: node.type === "RegularElement" && !UNDRAWN.has(name),
    attributes: parts.flatMap((part) => attribute(source, part) ?? []),
    spread: parts.some((part) => part.type === "SpreadAttribute"),
    text: onlyText ? { start: openingEnd(source, nameEnd, parts), end: closing } : undefined,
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
  walk(parse(source).fragment, (node) => {
    if (node.type === "Fragment") {
      const list = lists++;
      for (const child of node.nodes as Node[]) containers.set(child, list);
    }

    if (isElement(node)) found.push(element(source, node, containers.get(node)));
  });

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
