import MagicString from "magic-string";
import path from "node:path";
import type { AtRule, ChildNode, Container, Declaration, Document, Root, Rule } from "postcss";
import { blocksOf } from "./blocks.ts";
import { minWidthOf, type MinWidth } from "./breakpoints.ts";
import { cleanValue, parseCss, valueOf } from "./css.ts";
import type { StyleBlock } from "./language.ts";
import { offsetOf, positionOf, positionsIn } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";

export type Property = { property: string; value: string };

// The at-rules a rule can sit in and still be edited by its selector. A rule
// nested in another rule matches more than its own selector says, and one in
// `@scope` or `@keyframes` is not matched by its selector alone.
const GROUPS = ["media", "supports", "container", "layer"];

// The at-rules around a rule, outermost first, each as `@media (width < 40rem)`
// with its spacing collapsed, joined by a space: "" for a rule outside any.
// Undefined when something around the rule is not a group lienzo reads
// through.
function conditionOf(rule: Rule): string | undefined {
  const chain: string[] = [];

  let node: Container | Document | undefined = rule.parent;
  for (; node && node.type !== "root" && node.type !== "document"; node = node.parent) {
    const group = node as AtRule;
    if (group.type !== "atrule" || !GROUPS.includes(group.name.toLowerCase())) return undefined;

    chain.unshift(`@${group.name} ${group.params}`.trim());
  }

  return chain.join(" ").replace(/\s+/g, " ");
}

// A condition as it compares: `(min-width:40rem)` is `(min-width: 40rem)`.
const normalCondition = (condition: string) =>
  condition
    .replace(/\s+/g, " ")
    .replace(/ ?([(),:]) ?/g, "$1")
    .trim();

// `.card`, or `.card in @media (width < 40rem)`.
const named = (selector: string, condition: string) =>
  condition ? `${selector} in ${condition}` : selector;

// A selector list as it compares: the browser writes `.a, .b` and `a > b` for
// a source's `.a,.b` and `a>b`. A descendant space stays, so `.a .b` is not
// `.a.b`.
const normal = (selector: string) =>
  selector
    .replace(/\s+/g, " ")
    .replace(/ ?([>+~,]) ?/g, "$1")
    .trim();

// A rule, the block of the file it sits in and its condition. The rule's
// offsets count from the block's start.
type Placed = { rule: Rule; block: StyleBlock; condition: string };

// Where the rule starts in the file.
const startOf = ({ rule, block }: Placed) => block.start + rule.source!.start!.offset;

// The rules of the file that lienzo edits, across its blocks.
function editableRules(file: string, source: string): { ok: true; rules: Placed[] } | Refusal {
  const css = blocksOf(file, source);
  if (!css.ok) return css;

  const rules: Placed[] = [];
  for (const block of css.blocks) {
    parseCss(file, block.css).walkRules((rule) => {
      const condition = conditionOf(rule);
      if (condition !== undefined) rules.push({ rule, block, condition });
    });
  }

  return { ok: true, rules };
}

// The one rule whose whole selector list is `selector` under exactly the
// at-rules `condition` names; "" names a rule outside any. A component's
// blocks count together, so a selector two blocks state is refused.
function ruleIn(
  file: string,
  source: string,
  selector: string,
  condition: string,
): ({ ok: true } & Placed) | Refusal {
  const all = editableRules(file, source);
  if (!all.ok) return all;

  const wanted = normal(selector);
  const under = normalCondition(condition);
  const found = all.rules.filter(
    (placed) =>
      normal(placed.rule.selector) === wanted && normalCondition(placed.condition) === under,
  );

  const name = named(selector, condition.trim());
  if (found.length === 0) return refuse(`${file} has no rule ${name}`);
  if (found.length > 1) return refuse(`${file} has ${found.length} rules ${name}`);

  return { ok: true, ...found[0]! };
}

function declarationsOf(rule: Rule): Declaration[] {
  return (rule.nodes ?? []).filter((node): node is Declaration => node.type === "decl");
}

// Custom properties are case-sensitive; every other property is not.
function same(held: string, wanted: string): boolean {
  return held.startsWith("--") ? held === wanted : held.toLowerCase() === wanted.toLowerCase();
}

// The line the rule starts on, and its declarations in source order.
export function ruleOf(
  file: string,
  source: string,
  selector: string,
  condition = "",
): { ok: true; line: number; declarations: Property[] } | Refusal {
  const found = ruleIn(file, source, selector, condition);
  if (!found.ok) return found;

  const declarations = declarationsOf(found.rule).map((declaration) => ({
    property: declaration.prop,
    value: valueOf(declaration).value,
  }));
  const { line } = positionOf(source, startOf(found));

  return { ok: true, line, declarations };
}

// A rule's lines in its file, from 1 and both included, and the classes its
// selector names.
export type RuleLines = { first: number; last: number; condition: string; classes: string[] };

const CLASS_NAME = /\.(-?[A-Za-z_\u0080-\uffff][\w\u0080-\uffff-]*)/g;

// The lines of every rule lienzo edits, in source order. Empty for a file whose
// CSS lienzo does not read.
export function ruleLines(file: string, source: string): RuleLines[] {
  const all = editableRules(file, source);
  if (!all.ok) return [];

  const position = positionsIn(source);

  return all.rules.map((placed) => ({
    first: position(startOf(placed)).line,
    last: position(placed.block.start + placed.rule.source!.end!.offset - 1).line,
    condition: placed.condition,
    classes: [...placed.rule.selector.matchAll(CLASS_NAME)].map(([, name]) => name!),
  }));
}

// Where a rule the browser holds was written: an absolute path, and the line
// and column of the rule's selector, from 1.
export type Origin = { file: string; line: number; column: number };

// A source a map names relative to the stylesheet, as vite-plugin-svelte
// writes `App.svelte`. A path from `/` or a URL is not.
const relative = (source: string) => !path.isAbsolute(source) && !/^[a-z][\w+.-]*:/i.test(source);

// The node at `index` in a stylesheet: the first number counts the top-level
// rules, and each next one the rules of the group before it. The CSSOM counts
// them as `cssRules` does, without comments.
function nodeAt(root: Root, index: number[]): ChildNode | undefined {
  let nodes: ChildNode[] | undefined = root.nodes;
  let node: ChildNode | undefined;

  for (const at of index) {
    node = (nodes ?? []).filter((child) => child.type !== "comment")[at];
    nodes = node?.type === "atrule" ? node.nodes : undefined;
  }

  return node;
}

const PARSED_SHEETS = 8;
const parsedSheets = new Map<string, Root | null>();

// An inspector read asks for each matched rule, and most of them name the same
// stylesheet text. Parsing it and decoding its source map is the cost, so a
// parse is kept for the next ask. originOf only reads the tree.
function parsedSheet(file: string, css: string): Root | null {
  const key = `${file}\0${css}`;
  const kept = parsedSheets.get(key);
  if (kept !== undefined) return kept;

  let root: Root | null;
  try {
    root = parseCss(file, css);
  } catch {
    root = null;
  }

  parsedSheets.set(key, root);
  if (parsedSheets.size > PARSED_SHEETS) parsedSheets.delete(parsedSheets.keys().next().value!);

  return root;
}

// The source of the rule at `index` in a stylesheet the browser holds, as
// nodeAt counts it. The dev server writes the source map into the text, and
// `selector`, as the CSSOM states it, checks that the text is the one the
// index counts in. `from` is the absolute path of the file the stylesheet was
// served from, which a relative source in the map is resolved against.
export function originOf(
  css: string,
  index: number[],
  selector: string,
  from?: string,
): ({ ok: true } & Origin) | Refusal {
  if (from !== undefined && !path.isAbsolute(from))
    return refuse(`${from} is not an absolute path`);

  const root = parsedSheet(from ?? "stylesheet", css);
  if (!root) return refuse("the stylesheet does not parse");

  const rule = nodeAt(root, index);
  if (rule?.type !== "rule" || normal(rule.selector) !== normal(selector)) {
    return refuse(`the stylesheet has no rule ${selector} at ${index.join(".")}`);
  }

  const { input, start } = rule.source!;
  const mapped = input.map?.consumer().originalPositionFor({
    line: start!.line,
    column: start!.column - 1,
  });
  if (!mapped?.source) return refuse(`the stylesheet of ${selector} has no source map`);
  if (from === undefined && relative(mapped.source)) {
    return refuse(
      `the source map of ${selector} names ${mapped.source}, relative to an unnamed file`,
    );
  }

  const origin = input.origin(start!.line, start!.column);
  if (!origin || !origin.file) return refuse(`the source of ${selector} is not a file`);

  return { ok: true, file: origin.file, line: origin.line, column: origin.column };
}

// The selector and condition of the rule that starts at the line and column.
export function selectorAt(
  file: string,
  source: string,
  line: number,
  column: number,
): { ok: true; selector: string; condition: string } | Refusal {
  const all = editableRules(file, source);
  if (!all.ok) return all;

  const offset = offsetOf(source, { line, column });
  const found = all.rules.find((placed) => startOf(placed) === offset);

  return found
    ? { ok: true, selector: found.rule.selector, condition: found.condition }
    : refuse(`${file} has no rule at ${line}:${column} that lienzo edits`);
}

const PROPERTY = /^(--|-?[a-zA-Z_])[\w-]*$/;

// The text that adds a declaration after the rule's last one, in its
// indentation, or opens the empty rule with it.
function addition(source: string, rule: Rule, text: string): { at: number; insert: string } {
  const last = declarationsOf(rule).at(-1);

  if (last) {
    const end = last.source!.end!.offset;
    const indent = last.raws.before ?? "\n";

    return source[end - 1] === ";"
      ? { at: end, insert: `${indent}${text};` }
      : { at: end, insert: `;${indent}${text}` };
  }

  const outer = (rule.raws.before ?? "").split("\n").at(-1) ?? "";
  const selector = rule.raws.selector?.raw ?? rule.selector;
  const brace = rule.source!.start!.offset + selector.length + (rule.raws.between ?? "").length;
  const close = (rule.raws.after ?? "").includes("\n") ? "" : `\n${outer}`;

  return { at: brace + 1, insert: `\n${outer}  ${text};${close}` };
}

// The property and value as the stylesheet can hold them.
function declarable(property: string, value: string): ({ ok: true } & Property) | Refusal {
  const name = property.trim();
  if (!PROPERTY.test(name)) return refuse(`"${property}" cannot be a property`);

  const next = cleanValue(value);
  if (next === undefined) return refuse(`"${value}" cannot be a value of ${name}`);

  return { ok: true, property: name, value: next };
}

// Overwrites the value of a property in the rule, or adds the property as the
// rule's last declaration when the rule does not declare it.
export function patchRule(
  file: string,
  source: string,
  selector: string,
  property: string,
  value: string,
  condition = "",
): Patch {
  const found = ruleIn(file, source, selector, condition);
  if (!found.ok) return found;

  const declaration = declarable(property, value);
  if (!declaration.ok) return declaration;

  const { property: name, value: next } = declaration;
  const held = declarationsOf(found.rule).filter((declaration) => same(declaration.prop, name));
  if (held.length > 1) {
    return refuse(
      `${named(selector, condition.trim())} of ${file} declares ${name} ${held.length} times`,
    );
  }

  const out = new MagicString(source);
  const { start, css } = found.block;

  if (held[0]) {
    const span = valueOf(held[0]);
    out.overwrite(start + span.start, start + span.end, next);
  } else {
    const { at, insert } = addition(css, found.rule, `${name}: ${next}`);
    out.appendLeft(start + at, insert);
  }

  return { ok: true, code: out.toString() };
}

// The width a rule holds from, when one min-width query is all that is around
// it.
function widthOf(condition: string): number | undefined {
  const query = /^@media (.*)$/i.exec(condition)?.[1];

  return query === undefined ? undefined : minWidthOf(query);
}

const lineIndent = (before: string | undefined) => /\n([^\n]*)$/.exec(before ?? "")?.[1];

// A block under the query that holds the rule's selector and one declaration,
// in the rule's indentation.
function blockUnder(query: string, rule: Rule, declaration: string): string {
  const outer = lineIndent(rule.raws.before) ?? "";
  const inside = lineIndent(declarationsOf(rule)[0]?.raws.before);
  const step = (inside?.startsWith(outer) && inside.slice(outer.length)) || "  ";
  const selector = rule.selector.replace(/\n\s*/g, `\n${outer}${step}`);

  const lines = [
    `@media ${query} {`,
    `${step}${selector} {`,
    `${step}${step}${declaration};`,
    `${step}}`,
    "}",
  ];

  return lines.map((line) => outer + line).join("\n");
}

// Sets a property of the rule from a width up. When the file has the rule under
// that width, it is patched. Otherwise a new block takes the declaration, after
// the rule and its blocks from smaller widths: of the queries that hold, the
// last one in the file wins.
export function patchRuleFrom(
  file: string,
  source: string,
  selector: string,
  property: string,
  value: string,
  from: MinWidth,
): Patch {
  const base = ruleIn(file, source, selector, "");
  if (!base.ok) return base;

  const all = editableRules(file, source);
  if (!all.ok) return all;

  const placed = all.rules
    .filter(({ rule }) => normal(rule.selector) === normal(selector))
    .map((one) => ({ ...one, width: widthOf(one.condition) }));

  const held = placed.findLast(({ width }) => width === from.width);
  if (held) return patchRule(file, source, selector, property, value, held.condition);

  const declaration = declarable(property, value);
  if (!declaration.ok) return declaration;

  const smaller = placed
    .filter(({ width }) => width !== undefined && width < from.width)
    .map(({ rule, block }) => block.start + rule.parent!.source!.end!.offset);
  const end = Math.max(base.block.start + base.rule.source!.end!.offset, ...smaller);

  const text = `${declaration.property}: ${declaration.value}`;
  const out = new MagicString(source);
  out.appendLeft(end, `\n\n${blockUnder(from.query, base.rule, text)}`);

  return { ok: true, code: out.toString() };
}
