import MagicString from "magic-string";
import { elements, offsetOf, type Element } from "./jsx.ts";
import type { Location } from "./location.ts";

export type ClassAttribute = "className" | "class";

// A refusal carries the reason the source has no single span to change. The
// caller hands it to an agent, which can read the surrounding code.
export type Refusal = { ok: false; reason: string };
export type Patch = { ok: true; code: string } | Refusal;

export function refuse(reason: string): Refusal {
  return { ok: false, reason };
}

export function moved(at: Location): Refusal {
  return refuse(`no element starts at ${at.line}:${at.column}; the file changed`);
}

export function elementAt(source: string, at: Location): Element | undefined {
  const offset = offsetOf(source, at);

  return elements(at.file, source).find((candidate) => candidate.start === offset);
}

// Replaces the text between an element's tags, keeping the whitespace around it.
export function patchText(source: string, at: Location, text: string): Patch {
  const element = elementAt(source, at);
  if (!element) return moved(at);

  if (!element.text) {
    return refuse(`<${element.name}> holds elements or expressions, not only text`);
  }
  if (/[{}<>]/.test(text)) {
    return refuse("text with { } < or > needs an expression");
  }

  const { start, end } = element.text;
  const old = source.slice(start, end);
  const lead = /^\s*/.exec(old)?.[0] ?? "";
  const trail = old.trim() ? (/\s*$/.exec(old)?.[0] ?? "") : "";

  const out = new MagicString(source);
  if (start === end) out.appendLeft(start, text);
  else out.overwrite(start, end, lead + text.trim() + trail);

  return { ok: true, code: out.toString() };
}

// Rewrites the class list of the element whose tag starts at `at`.
export function patchClasses(
  source: string,
  at: Location,
  attribute: ClassAttribute,
  change: (list: string) => string,
): Patch {
  const element = elementAt(source, at);
  if (!element) return moved(at);

  const out = new MagicString(source);
  const held = element.attributes.find((candidate) => candidate.name === attribute);

  if (!held) {
    // A spread may carry the class, and which one wins depends on its order.
    if (element.spread) {
      return refuse(`<${element.name}> spreads props that may set ${attribute}`);
    }

    const list = change("");
    if (list) out.appendLeft(element.nameEnd, ` ${attribute}="${list}"`);

    return { ok: true, code: out.toString() };
  }

  if (held.value?.literal === undefined) {
    return refuse(`${attribute} of <${element.name}> is computed, not a literal`);
  }

  const list = change(held.value.literal);
  if (/["{}\\`]/.test(list)) return refuse(`"${list}" cannot be a class list`);

  out.overwrite(held.value.start, held.value.end, `"${list}"`);

  return { ok: true, code: out.toString() };
}
