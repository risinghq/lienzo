import { defaultTreeAdapter, parse, type DefaultTreeAdapterTypes } from "parse5";
import type { Attribute, Element, StyleBlock } from "../language.ts";
import { isBlank, type Named, type Piece } from "../pieces.ts";

type Tree = DefaultTreeAdapterTypes.Element;
type Child = DefaultTreeAdapterTypes.ChildNode;
type Parent = DefaultTreeAdapterTypes.ParentNode;

const { isElementNode, isTextNode } = defaultTreeAdapter;

// Tags whose text is code, or markup the page does not draw.
const UNDRAWN = new Set(["script", "style", "noscript"]);

// A `<template>` keeps what it holds apart from its own children.
const childrenOf = (node: Parent): Child[] =>
  "content" in node ? node.content.childNodes : node.childNodes;

// Every element that a tag of the source opens, with the node around it. The
// parser adds the tags a page leaves out, such as `<tbody>`, with no place in
// the source. It also opens a misnested `<b>` a second time, from the same tag.
function* opened(parent: Parent, seen = new Set<number>()): Generator<[Tree, Parent]> {
  for (const node of childrenOf(parent)) {
    if (!isElementNode(node)) continue;

    const start = node.sourceCodeLocation?.startTag?.startOffset;
    if (start !== undefined && !seen.has(start)) {
      seen.add(start);
      yield [node, parent];
    }
    yield* opened(node, seen);
  }
}

const pageOf = (source: string) => parse(source, { sourceCodeLocationInfo: true });

function attributesOf(source: string, node: Tree): Attribute[] {
  const places = node.sourceCodeLocation?.attrs ?? {};

  // SVG gets `viewBox` from the parser, which places it as `viewbox`.
  const values = new Map(node.attrs.map(({ name, value }) => [name.toLowerCase(), value]));

  return Object.entries(places).map(([name, { startOffset: start, endOffset: end }]) => {
    const equals = /^[^\s=]+\s*=\s*/.exec(source.slice(start, end));
    if (!equals) return { name, start, end };

    const literal = values.get(name);
    return { name, start, end, value: { start: start + equals[0].length, end, literal } };
  });
}

function piecesOf(source: string, children: Child[]): Piece[] {
  return children.filter(isTextNode).flatMap((node): Piece[] => {
    const place = node.sourceCodeLocation;
    if (!place) return [];

    const { startOffset: start, endOffset: end } = place;
    const value = source.slice(start, end);

    return isBlank(value) ? [] : [{ start, end, value, form: "markup" }];
  });
}

function element(source: string, node: Tree, container: number): Element {
  const { startTag, endTag, startOffset: start, endOffset: end } = node.sourceCodeLocation!;
  const nameEnd = start + 1 + node.tagName.length;
  const children = childrenOf(node);
  const undrawn = UNDRAWN.has(node.tagName);
  const onlyText = endTag !== undefined && children.every(isTextNode);

  return {
    name: source.slice(start + 1, nameEnd),
    start,
    nameEnd,
    end,
    container,
    reads: () => new Set(),
    host: !undrawn,
    attributes: attributesOf(source, node),
    spread: false,
    text: onlyText ? { start: startTag!.endOffset, end: endTag.startOffset } : undefined,
    pieces: undrawn ? [] : piecesOf(source, children),
    keys: () => new Set(),
  };
}

// Every element of the page, in source order. HTML has no syntax error: the
// parser reads any text as a browser does.
export function elements(_file: string, source: string): Element[] {
  const containers = new Map<Parent, number>();
  const numberOf = (parent: Parent) => {
    if (!containers.has(parent)) containers.set(parent, containers.size);
    return containers.get(parent)!;
  };

  const found = [...opened(pageOf(source))]
    .map(([node, parent]) => element(source, node, numberOf(parent)))
    .sort((a, b) => a.start - b.start);

  // The browser moves a `<div>` out of the `<table>` it is written in. The
  // table then has no child, yet its tags hold more than text.
  return found.map((each, index) => {
    const next = found[index + 1];
    const holdsTag = each.text && next && next.start < each.text.end;

    return holdsTag ? { ...each, text: undefined } : each;
  });
}

// A page imports nothing by name.
export const defaultImports = (): Map<string, string> => new Map();

export const strings = (): Named[] => [];

export function styles(_file: string, source: string): StyleBlock[] {
  return [...opened(pageOf(source))].flatMap(([node]) => {
    const { startTag, endTag } = node.sourceCodeLocation!;
    if (node.tagName !== "style" || !startTag || !endTag) return [];

    const start = startTag.endOffset;
    const lang = node.attrs.find(({ name }) => name === "lang")?.value;

    return [{ start, css: source.slice(start, endTag.startOffset), lang }];
  });
}
