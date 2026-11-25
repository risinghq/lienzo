import MagicString from "magic-string";
import type { Container, Declaration, Document, Rule } from "postcss";
import { cleanValue, conditional, parseCss, valueOf } from "./css.ts";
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

// The one rule whose whole selector list is `selector`, outside any condition.
function ruleIn(
  file: string,
  source: string,
  selector: string,
): { ok: true; rule: Rule } | Refusal {
  const found: Rule[] = [];
  const wanted = normal(selector);

  parseCss(file, source).walkRules((rule) => {
    const same = normal(rule.selector) === wanted;

    if (same && !nested(rule.parent) && !conditional(rule.parent)) found.push(rule);
  });

  if (found.length === 0) return refuse(`${file} has no rule ${selector}`);
  if (found.length > 1) return refuse(`${file} has ${found.length} rules ${selector}`);

  return { ok: true, rule: found[0]! };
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

// The source of the rule at `index` among the top-level rules of a stylesheet
// the browser holds. The CSSOM counts them as `cssRules` does, without
// comments. The dev server writes the source map into the text, and `selector`,
// as the CSSOM states it, checks that the text is the one the index counts in.
export function originOf(
  css: string,
  index: number,
  selector: string,
): ({ ok: true } & Origin) | Refusal {
  let root;
  try {
    root = parseCss("stylesheet", css);
  } catch {
    return refuse("the stylesheet does not parse");
  }

  const rule = (root.nodes ?? []).filter((node) => node.type !== "comment")[index];
  if (rule?.type !== "rule" || normal(rule.selector) !== normal(selector)) {
    return refuse(`the stylesheet has no rule ${selector} at ${index}`);
  }

  const start = rule.source!.start!;
  const origin = rule.source!.input.origin(start.line, start.column);
  if (!origin || !origin.file) return refuse(`the stylesheet of ${selector} has no source map`);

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
  let selector: string | undefined;

  parseCss(file, source).walkRules((rule) => {
    const start = rule.source!.start!;
    const here = start.line === line && start.column === column;

    if (here && !nested(rule.parent) && !conditional(rule.parent)) selector = rule.selector;
  });

  return selector === undefined
    ? refuse(`${file} has no rule at ${line}:${column} outside a condition`)
    : { ok: true, selector };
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

  if (held[0]) {
    const span = valueOf(held[0]);
    out.overwrite(span.start, span.end, next);
  } else {
    const { at, insert } = addition(source, found.rule, `${name}: ${next}`);
    out.appendLeft(at, insert);
  }

  return { ok: true, code: out.toString() };
}
