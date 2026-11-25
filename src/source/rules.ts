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

// The one rule whose whole selector list is `selector`, outside any condition.
function ruleIn(
  file: string,
  source: string,
  selector: string,
): { ok: true; rule: Rule } | Refusal {
  const found: Rule[] = [];

  parseCss(file, source).walkRules((rule) => {
    const alone = rule.selectors.length === 1 && rule.selectors[0] === selector;

    if (alone && !nested(rule.parent) && !conditional(rule.parent)) found.push(rule);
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
