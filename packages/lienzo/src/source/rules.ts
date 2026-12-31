import MagicString from "magic-string";
import path from "node:path";
import type { AtRule, Container, Declaration, Document, Rule } from "postcss";
import { blocksOf } from "./blocks.ts";
import { minWidthOf, type MinWidth } from "./breakpoints.ts";
import { cleanValue, parseCss, valueOf } from "./css.ts";
import { held } from "./held.ts";
import type { StyleBlock } from "./language.ts";
import { offsetOf, positionOf, positionsIn } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { shorthandOf, withSide } from "./sides.ts";
import { unitOf } from "./structure.ts";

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
const editableRules = held((file, source): { ok: true; rules: Placed[] } | Refusal => {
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
});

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

// The selectors of the rules that hold on every screen, in source order. Empty
// for a file whose CSS lienzo does not read.
export function plainSelectors(file: string, source: string): string[] {
  const all = editableRules(file, source);
  if (!all.ok) return [];

  return all.rules.filter(({ condition }) => condition === "").map(({ rule }) => rule.selector);
}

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

// The rules of a stylesheet, by the offset each starts at.
const rulesByStart = held((file, css): Map<number, Rule> => {
  const rules = new Map<number, Rule>();
  parseCss(file, css).walkRules((rule) => {
    rules.set(rule.source!.start!.offset, rule);
  });

  return rules;
});

// The source of the rule that starts at an offset of a stylesheet, as the dev
// server serves it with its source map in the text. `from` is the absolute path
// of the file the stylesheet was served from, which a relative source in the
// map is resolved against.
export function originOf(
  css: string,
  offset: number,
  from?: string,
): ({ ok: true } & Origin) | Refusal {
  if (from !== undefined && !path.isAbsolute(from))
    return refuse(`${from} is not an absolute path`);

  let rule: Rule | undefined;
  try {
    rule = rulesByStart(from ?? "stylesheet", css).get(offset);
  } catch {
    return refuse("the stylesheet does not parse");
  }
  if (!rule) return refuse(`no rule of the stylesheet starts at ${offset}`);

  const { selector } = rule;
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

// The property as the stylesheet can hold it.
function nameOf(property: string): string | undefined {
  const name = property.trim();

  return PROPERTY.test(name) ? name : undefined;
}

// The one declaration of a property in the rule, or nothing when it has none.
function declaredOnce(
  file: string,
  { rule, condition }: Placed,
  property: string,
): { ok: true; held?: Declaration } | Refusal {
  const held = declarationsOf(rule).filter(({ prop }) => same(prop, property));
  if (held.length > 1) {
    return refuse(
      `${named(rule.selector, condition)} of ${file} declares ${property} ${held.length} times`,
    );
  }

  return { ok: true, held: held[0] };
}

// Takes a declaration out with the space before it. The rule stays when it was
// the last one: an element is styled through it.
function without(source: string, { block }: Placed, { source: place }: Declaration): string {
  const start = place!.start!.offset;
  const space = /\s*$/.exec(block.css.slice(0, start))![0].length;

  return new MagicString(source)
    .remove(block.start + start - space, block.start + place!.end!.offset)
    .toString();
}

// The shorthand of the rule that sets this side, and its value with the side
// changed. Nothing when a longhand after it, such as `padding-inline`, may set
// the side again.
function inShorthand(
  rule: Rule,
  property: string,
  value: string,
): { held: Declaration; value: string } | undefined {
  const named = shorthandOf(property);
  if (!named) return undefined;

  const { shorthand, side } = named;
  const declarations = declarationsOf(rule);
  const place = declarations.findLastIndex(({ prop }) => same(prop, shorthand));
  const held = declarations[place];
  if (!held) return undefined;

  const logical = new RegExp(`^${shorthand}-(inline|block)`, "i");
  if (declarations.slice(place).some(({ prop }) => logical.test(prop))) return undefined;

  const next = withSide(valueOf(held).value, side, value);

  return next === undefined ? undefined : { held, value: next };
}

// Overwrites the value of a property in the rule, or its side in the shorthand
// that states it, or else adds the property as the rule's last declaration. An
// empty value removes the property.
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

  const name = nameOf(property);
  if (name === undefined) return refuse(`"${property}" cannot be a property`);

  const declared = declaredOnce(file, found, name);
  if (!declared.ok) return declared;

  const { held } = declared;
  if (!value.trim()) return { ok: true, code: held ? without(source, found, held) : source };

  const next = cleanValue(value);
  if (next === undefined) return refuse(`"${value}" cannot be a value of ${name}`);

  const out = new MagicString(source);
  const { start, css } = found.block;

  const stated = held ? { held, value: next } : inShorthand(found.rule, name, next);

  if (stated) {
    const span = valueOf(stated.held);
    out.overwrite(start + span.start, start + span.end, stated.value);
  } else {
    const { at, insert } = addition(css, found.rule, `${name}: ${next}`);
    out.appendLeft(start + at, insert);
  }

  return { ok: true, code: out.toString() };
}

// The class name, or it with the first number that makes it one the CSS does
// not name.
export function freeClass(css: string, name: string): string {
  const isUsed = (one: string) => new RegExp(`\\.${one}(?![\\w-])`).test(css);

  let free = name;
  for (let count = 2; isUsed(free); count++) free = `${name}${count}`;

  return free;
}

// Adds a rule at the end of a stylesheet, or of a component's last style block.
export function addRule(
  file: string,
  source: string,
  selector: string,
  properties: Property[],
): Patch {
  const css = blocksOf(file, source);
  if (!css.ok) return css;
  const block = css.blocks.at(-1);
  if (!block) return refuse(`${file} has no style block`);

  const declarations: string[] = [];
  for (const { property, value } of properties) {
    const name = nameOf(property);
    const clean = cleanValue(value);
    if (name === undefined) return refuse(`"${property}" cannot be a property`);
    if (clean === undefined) return refuse(`"${value}" cannot be a value of ${name}`);
    declarations.push(`${name}: ${clean};`);
  }

  const last = parseCss(file, block.css).last;
  const indent = lineIndent(last?.raws.before) ?? "";
  const unit = unitOf(block.css) ?? "  ";
  const lines = [`${selector} {`, ...declarations.map((line) => unit + line), "}"];

  const end = block.css.trimEnd().length;
  const isTag = block.start > 0;
  const gap = end > 0 ? "\n\n" : isTag ? "\n" : "";
  const close = end === block.css.length ? "\n" : "";
  const rule = lines.map((line) => indent + line).join("\n");

  const out = new MagicString(source);
  out.appendLeft(block.start + end, gap + rule + close);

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

  const name = nameOf(property);
  if (name === undefined) return refuse(`"${property}" cannot be a property`);
  if (!value.trim()) return { ok: true, code: source };

  const next = cleanValue(value);
  if (next === undefined) return refuse(`"${value}" cannot be a value of ${name}`);

  const smaller = placed
    .filter(({ width }) => width !== undefined && width < from.width)
    .map(({ rule, block }) => block.start + rule.parent!.source!.end!.offset);
  const end = Math.max(base.block.start + base.rule.source!.end!.offset, ...smaller);

  const out = new MagicString(source);
  out.appendLeft(end, `\n\n${blockUnder(from.query, base.rule, `${name}: ${next}`)}`);

  return { ok: true, code: out.toString() };
}
