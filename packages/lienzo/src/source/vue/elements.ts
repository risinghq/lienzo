import { parse as parseSfc } from "@vue/compiler-sfc";
import { parseSync } from "oxc-parser";
import { defaultImportsOf, isNode, memberOf, type MemberName, type Node } from "../estree.ts";
import type { Attribute, Element, StyleBlock } from "../language.ts";
import { namesInText } from "../names.ts";
import {
  isBlank,
  keysRead,
  shifted,
  stringsIn,
  stringsOf,
  type Named,
  type Piece,
} from "../pieces.ts";
import type { Region } from "../region.ts";
import type { Single } from "../single.ts";
import { vueGives, vueSignature } from "./signature.ts";

// The node and tag types the template AST numbers, from @vue/compiler-core:
// ELEMENT=1, TEXT=2, INTERPOLATION=5, ATTRIBUTE=6, DIRECTIVE=7; ElementTypes.ELEMENT=0.
const KIND = { ELEMENT: 1, TEXT: 2, INTERPOLATION: 5, ATTRIBUTE: 6, DIRECTIVE: 7, PLAIN: 0 };

type Span = { offset: number };

type Loc = { start: Span; end: Span; source: string };

type Prop = {
  type: number;
  name: string;
  rawName?: string;
  arg?: { content: string; isStatic: boolean };
  exp?: { content: string; loc: Loc };
  value?: { content: string; loc: Loc };
  loc: Loc;
};

type TemplateNode = {
  type: number;
  tag?: string;
  tagType?: number;
  props?: Prop[];
  children?: TemplateNode[];
  // The expression of a `{{ }}`.
  content?: string | { content: string };
  loc: Loc;
};

type Block = { content: string; lang?: string; loc: Loc };

type Descriptor = {
  template?: { ast: { children: TemplateNode[] }; lang?: string };
  script?: Block | null;
  scriptSetup?: Block | null;
  styles: Block[];
};

function sfc(file: string, source: string): Descriptor {
  // An empty script still takes an import.
  const { descriptor, errors } = parseSfc(source, { filename: file, ignoreEmpty: false });

  const first = errors[0];
  if (first) throw new Error(`${file}: ${first.message}`);

  return descriptor as Descriptor;
}

// The offset after the `>` that ends the opening tag. Only spaces and a `/`
// sit between the last prop and it.
function openingEnd(source: string, nameEnd: number, props: Prop[]): number {
  const last = Math.max(nameEnd, ...props.map((prop) => prop.loc.end.offset));

  return source.indexOf(">", last) + 1;
}

// The offset of the closing tag, when the element has one. A void element and
// a self-closing one have none.
function closingStart(source: string, node: TemplateNode, name: string): number | undefined {
  const closing = `</${name}>`;

  return source.endsWith(closing, node.loc.end.offset)
    ? node.loc.end.offset - closing.length
    : undefined;
}

// `:class="styles.card"` and `v-bind:class`: the value is one expression. Its
// member is read from a program that wraps it in parens, so an object literal
// reads as an expression too.
function memberOfBound(content: string): MemberName | undefined {
  const { program, errors } = parseSync("class.ts", `(${content})`);
  const statement = errors.length === 0 ? (program.body[0] as unknown as Node) : undefined;

  if (!statement || statement.type !== "ExpressionStatement" || !isNode(statement.expression)) {
    return undefined;
  }

  let expression = statement.expression;
  while (expression.type === "ParenthesizedExpression" && isNode(expression.expression)) {
    expression = expression.expression;
  }

  return memberOf(expression);
}

// `:x` and `v-bind:x` name the prop or attribute they set, computed. `v-bind`
// with no argument spreads props. `:x` with no value is Vue's shorthand for
// `:x="x"`: computed, with no span of its own.
function bound(source: string, prop: Prop): Attribute | "spread" | undefined {
  if (prop.name !== "bind") return undefined;
  if (prop.arg === undefined) return "spread";

  const { arg, exp } = prop;
  if (!arg.isStatic) return { name: prop.rawName ?? "v-bind", ...offsets(prop.loc) };

  const end = prop.loc.end.offset;
  if (exp === undefined)
    return { name: arg.content, ...offsets(prop.loc), value: { start: end, end } };

  // The value span holds the quotes, as a literal's does.
  const eq = source.indexOf("=", prop.loc.start.offset + (prop.rawName ?? "").length);
  let start = eq + 1;
  while (/\s/.test(source[start] ?? "")) start++;

  return {
    name: arg.content,
    ...offsets(prop.loc),
    value: {
      start,
      end,
      member: arg.content === "class" ? memberOfBound(exp.content) : undefined,
    },
  };
}

function offsets(loc: Loc): { start: number; end: number } {
  return { start: loc.start.offset, end: loc.end.offset };
}

function attribute(source: string, prop: Prop): Attribute | "spread" | undefined {
  if (prop.type === KIND.DIRECTIVE) return bound(source, prop);
  if (prop.type !== KIND.ATTRIBUTE) return undefined;

  const whole = { name: prop.name, ...offsets(prop.loc) };
  if (prop.value === undefined) return whole;

  return {
    ...whole,
    value: { ...offsets(prop.value.loc), literal: prop.value.content },
  };
}

// Directives that chain an element to its neighbours.
const CHAIN = new Set(["if", "else-if", "else"]);

// Directives that bind names for what the element holds, or decide whether it
// is drawn.
const HOLDING = new Set([...CHAIN, "for", "slot"]);

const directives = (node: TemplateNode) =>
  (node.props ?? []).filter((prop) => prop.type === KIND.DIRECTIVE);

// `:x` with no value reads `x`.
const namesOf = (props: Prop[]) =>
  props.flatMap((prop) => [
    ...namesInText(prop.exp?.content ?? (prop.name === "bind" ? (prop.arg?.content ?? "") : "")),
    ...(prop.arg && !prop.arg.isStatic ? namesInText(prop.arg.content) : []),
  ]);

// The variable a component's tag reads: `<my-card>` and `<MyCard>` name
// `MyCard`, and `<Menu.Item>` names `Menu`.
function componentOf(tag: string): string {
  const [name] = tag.split(".") as [string];

  return name.replace(/(?:^|-)([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

const isComponent = (node: TemplateNode) =>
  node.type === KIND.ELEMENT && node.tagType !== KIND.PLAIN;

// What `v-for="(item, index) in items"` and `v-slot="{ item }"` bind.
const boundIn = (props: Prop[]) =>
  props.flatMap(({ name, exp }) => {
    if (name === "slot") return namesInText(exp?.content ?? "");

    return name === "for" ? namesInText(exp?.content.split(/\s(?:in|of)\s/)[0] ?? "") : [];
  });

const bindsOf = (node: TemplateNode): string[] => [
  ...boundIn(directives(node)),
  ...(node.children ?? []).flatMap(bindsOf),
];

function readsOf(node: TemplateNode): string[] {
  const content = typeof node.content === "object" ? node.content.content : "";

  return [
    ...(isComponent(node) ? [componentOf(node.tag!)] : []),
    ...(node.type === KIND.INTERPOLATION ? namesInText(content) : []),
    ...namesOf(directives(node)),
    ...(node.children ?? []).flatMap(readsOf),
  ];
}

// The expression of a `{{ }}`, and what to add to its offsets for the file's.
function interpolated(source: string, node: TemplateNode): { code: Node; by: number } | undefined {
  const text = typeof node.content === "object" ? node.content.content : "";
  const { program, errors } = parseSync("text.ts", `(${text})`);
  const statement = errors.length === 0 ? (program.body[0] as unknown as Node) : undefined;
  if (!statement || !isNode(statement.expression)) return undefined;

  return { code: statement.expression, by: source.indexOf(text, node.loc.start.offset + 2) - 1 };
}

function textsOf(source: string, nodes: TemplateNode[]) {
  const pieces: Piece[] = [];
  const keys: string[] = [];

  for (const node of nodes) {
    if (node.type === KIND.TEXT) {
      const { start, end } = offsets(node.loc);
      const value = source.slice(start, end);
      if (!isBlank(value)) pieces.push({ start, end, value, form: "markup" });
    } else if (node.type === KIND.INTERPOLATION) {
      const held = interpolated(source, node);
      if (!held) continue;
      pieces.push(...shifted(stringsOf(held.code), held.by));
      keys.push(...keysRead(held.code));
    }
  }

  return { pieces, keys };
}

type Place = { container: number; region?: Region; inside?: Region };

function element(source: string, node: TemplateNode, place: Place): Element {
  const name = node.tag!;
  const start = node.loc.start.offset;
  const nameEnd = start + 1 + name.length;
  const props = node.props ?? [];

  const parts = props.map((prop) => attribute(source, prop));
  const attributes = parts.flatMap((part) => (part === "spread" || !part ? [] : [part]));
  const link = directives(node).find((prop) => CHAIN.has(prop.name));

  const children = node.children ?? [];
  const closing = closingStart(source, node, name);
  const computed = props.some(
    (prop) => prop.type === KIND.DIRECTIVE && (prop.name === "text" || prop.name === "html"),
  );
  const texts = textsOf(source, computed ? [] : children);
  const onlyText =
    closing !== undefined && !computed && children.every((child) => child.type === KIND.TEXT);

  return {
    name,
    start,
    nameEnd,
    end: node.loc.end.offset,
    ...place,
    reads: () => new Set(readsOf(node)),
    binds: () => new Set(bindsOf(node)),
    chain: link && (link.name === "if" ? "first" : "next"),
    // tagType ELEMENT is a tag the browser draws. Components, `<slot>`,
    // `<template>`, `<component>` and the built-ins are the other tag types.
    host: node.tagType === KIND.PLAIN,
    attributes,
    spread: parts.includes("spread"),
    text: onlyText ? { start: openingEnd(source, nameEnd, props), end: closing } : undefined,
    pieces: texts.pieces,
    keys: () => new Set(texts.keys),
  };
}

// Every node's children are one list of siblings; `container` numbers the one
// that holds the node.
function walk(
  nodes: TemplateNode[],
  container: number,
  region: Region | undefined,
  next: () => number,
  visit: (node: TemplateNode, place: Place) => void,
) {
  // A `v-else` is drawn by the tests of the elements before it.
  let tests: Prop[] = [];

  for (const node of nodes) {
    const holding = directives(node).filter((prop) => HOLDING.has(prop.name));
    const chain = holding.filter((prop) => CHAIN.has(prop.name));
    if (chain.some((prop) => prop.name === "if")) tests = [];
    tests = [...tests, ...chain];

    const held = [...holding, ...(chain.length > 0 ? tests : [])];
    const inside =
      held.length > 0
        ? {
            within: region,
            names: () => new Set(namesOf(held)),
            binds: () => new Set(boundIn(holding)),
          }
        : region;
    visit(node, { container, region, inside });
    walk(node.children ?? [], next(), inside, next, visit);
  }
}

// Every element of the template, in source order. Throws on a syntax error,
// and on a template in another language, which has no elements to stamp.
export function elements(file: string, source: string): Element[] {
  const { template } = sfc(file, source);
  if (!template) return [];
  if (template.lang !== undefined && template.lang !== "html") {
    throw new Error(`${file}: the template is ${template.lang}, not html`);
  }

  const found: Element[] = [];
  let lists = 1;
  const next = () => lists++;

  // List 0 is the template's top level.
  walk(template.ast.children, 0, undefined, next, (node, place) => {
    if (node.type === KIND.ELEMENT) found.push(element(source, node, place));
  });

  return found;
}

// The default imports of `<script>` and `<script setup>`, which the template
// both sees.
export function defaultImports(file: string, source: string): Map<string, string> {
  const { script, scriptSetup } = sfc(file, source);
  const found = new Map<string, string>();

  for (const block of [script, scriptSetup]) {
    if (!block?.content.trim()) continue;

    const lang = block.lang ?? "js";
    const { program, errors } = parseSync(`${file}.${lang}`, block.content);
    const first = errors[0];
    if (first) throw new Error(`${file}: ${first.message}`);

    defaultImportsOf(program as unknown as Node, found);
  }

  return found;
}

export function strings(file: string, source: string): Named[] {
  const { script, scriptSetup } = sfc(file, source);

  return [script, scriptSetup].flatMap((block) => {
    if (!block?.content.trim()) return [];
    const { program } = parseSync(`${file}.${block.lang ?? "js"}`, block.content);

    return shifted(stringsIn(program as unknown as Node), block.loc.start.offset);
  });
}

// `<slot>` with nothing of its own to show is where a tag's text goes.
function showsText({ tag, props = [], children = [] }: TemplateNode): boolean {
  const name = props.find((prop) => prop.name === "name" || prop.arg?.content === "name");
  const isDefault = !name || name.value?.content === "default";
  const isBare = children.every(({ type, loc }) => type === KIND.TEXT && !loc.source.trim());

  return tag === "slot" && isDefault && isBare;
}

export function single(file: string, source: string): Single {
  const { template, script, scriptSetup } = sfc(file, source);
  const found: Single = {
    scripts: [],
    signature: vueSignature,
    gives: vueGives,
    text: false,
    tags: [],
  };

  for (const block of [script, scriptSetup]) {
    if (!block) continue;
    const { start, end } = block.loc;
    const registers = block === scriptSetup;
    found.scripts.push({ start: start.offset, end: end.offset, lang: block.lang, registers });
  }

  const read = (node: TemplateNode) => {
    if (node.type !== KIND.ELEMENT) return;
    found.text ||= showsText(node);
    if (node.tagType !== KIND.PLAIN) found.tags.push(node.tag!);
  };
  walk(template?.ast?.children ?? [], 0, undefined, () => 0, read);

  return found;
}

// Every `<style>`, scoped, module or global. A block's content is the text
// between its tags.
export function styles(file: string, source: string): StyleBlock[] {
  return sfc(file, source).styles.map((block) => ({
    start: block.loc.start.offset,
    css: block.content,
    lang: block.lang,
  }));
}
