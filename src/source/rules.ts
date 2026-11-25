import MagicString from "magic-string";
import path from "node:path";
import type { Container, Declaration, Document, Rule } from "postcss";
import { blocksOf } from "./blocks.ts";
import { cleanValue, conditional, parseCss, valueOf } from "./css.ts";
import type { StyleBlock } from "./language.ts";
import { offsetOf } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";

export type Property = { property: string; value: string };

// A rule nested in another rule matches more than its own selector says.
function nested(node: Container | Document | undefined): boolean {
  if (!node || node.type === "root" || node.type === "document") return false;

  return node.type === "rule" || nested(node.parent);
}

// A selector list as it compares: the browser writes `.a, .b` and `a > b` for
// a source's `.a,.b` and `a>b`. A descendant space stays, so `.a .b` is not
// `.a.b`.
const normal = (selector: string) =>
  selector
    .replace(/\s+/g, " ")
    .replace(/ ?([>+~,]) ?/g, "$1")
    .trim();

// A rule and the block of the file it sits in. The rule's offsets count from
// the block's start.
type Placed = { rule: Rule; block: StyleBlock };

// The rules of the file outside any condition or other rule, across its
// blocks.
function plainRules(file: string, source: string): { ok: true; rules: Placed[] } | Refusal {
  const css = blocksOf(file, source);
  if (!css.ok) return css;

  const rules: Placed[] = [];
  for (const block of css.blocks) {
    parseCss(file, block.css).walkRules((rule) => {
      if (!nested(rule.parent) && !conditional(rule.parent)) rules.push({ rule, block });
    });
  }

  return { ok: true, rules };
}

// The one rule whose whole selector list is `selector`, outside any condition.
// A component's blocks count together, so a selector two blocks state is
// refused.
function ruleIn(file: string, source: string, selector: string): ({ ok: true } & Placed) | Refusal {
  const all = plainRules(file, source);
  if (!all.ok) return all;

  const wanted = normal(selector);
  const found = all.rules.filter(({ rule }) => normal(rule.selector) === wanted);

  if (found.length === 0) return refuse(`${file} has no rule ${selector}`);
  if (found.length > 1) return refuse(`${file} has ${found.length} rules ${selector}`);

  return { ok: true, ...found[0]! };
}

function declarationsOf(rule: Rule): Declaration[] {
  return (rule.nodes ?? []).filter((node): node is Declaration => node.type === "decl");
}

// Custom properties are case-sensitive; every other property is not.
function same(held: string, wanted: string): boolean {
  return held.startsWith("--") ? held === wanted : held.toLowerCase() === wanted.toLowerCase();
}

// The declarations of the rule, in source order.
export function ruleOf(
  file: string,
  source: string,
  selector: string,
): { ok: true; declarations: Property[] } | Refusal {
  const found = ruleIn(file, source, selector);
  if (!found.ok) return found;

  const declarations = declarationsOf(found.rule).map((declaration) => ({
    property: declaration.prop,
    value: valueOf(declaration).value,
  }));

  return { ok: true, declarations };
}

// Where a rule the browser holds was written: an absolute path, and the line
// and column of the rule's selector, from 1.
export type Origin = { file: string; line: number; column: number };

// A source a map names relative to the stylesheet, as vite-plugin-svelte
// writes `App.svelte`. A path from `/` or a URL is not.
const relative = (source: string) => !path.isAbsolute(source) && !/^[a-z][\w+.-]*:/i.test(source);

// The source of the rule at `index` among the top-level rules of a stylesheet
// the browser holds. The CSSOM counts them as `cssRules` does, without
// comments. The dev server writes the source map into the text, and `selector`,
// as the CSSOM states it, checks that the text is the one the index counts in.
// `from` is the absolute path of the file the stylesheet was served from, which
// a relative source in the map is resolved against.
export function originOf(
  css: string,
  index: number,
  selector: string,
  from?: string,
): ({ ok: true } & Origin) | Refusal {
  if (from !== undefined && !path.isAbsolute(from))
    return refuse(`${from} is not an absolute path`);

  let root;
  try {
    root = parseCss(from ?? "stylesheet", css);
  } catch {
    return refuse("the stylesheet does not parse");
  }

  const rule = (root.nodes ?? []).filter((node) => node.type !== "comment")[index];
  if (rule?.type !== "rule" || normal(rule.selector) !== normal(selector)) {
    return refuse(`the stylesheet has no rule ${selector} at ${index}`);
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

// The selector of the rule that starts at the line and column, outside any
// condition or other rule.
export function selectorAt(
  file: string,
  source: string,
  line: number,
  column: number,
): { ok: true; selector: string } | Refusal {
  const all = plainRules(file, source);
  if (!all.ok) return all;

  const offset = offsetOf(source, { line, column });
  const found = all.rules.find(
    ({ rule, block }) => block.start + rule.source!.start!.offset === offset,
  );

  return found
    ? { ok: true, selector: found.rule.selector }
    : refuse(`${file} has no rule at ${line}:${column} outside a condition`);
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

// Overwrites the value of a property in the rule, or adds the property as the
// rule's last declaration when the rule does not declare it.
export function patchRule(
  file: string,
  source: string,
  selector: string,
  property: string,
  value: string,
): Patch {
  const found = ruleIn(file, source, selector);
  if (!found.ok) return found;

  const name = property.trim();
  if (!PROPERTY.test(name)) return refuse(`"${property}" cannot be a property`);

  const next = cleanValue(value);
  if (next === undefined) return refuse(`"${value}" cannot be a value of ${name}`);

  const held = declarationsOf(found.rule).filter((declaration) => same(declaration.prop, name));
  if (held.length > 1) {
    return refuse(`${selector} in ${file} declares ${name} ${held.length} times`);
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
