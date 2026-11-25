import MagicString from "magic-string";
import { elements, offsetOf } from "./jsx.ts";
import type { Location } from "./location.ts";

export type ClassAttribute = "className" | "class";

// A refusal carries the reason the source has no single span to change. The
// caller hands it to an agent, which can read the surrounding code.
export type Patch = { ok: true; code: string } | { ok: false; reason: string };

// Rewrites the class list of the element whose tag starts at `at`.
export function patchClasses(
  source: string,
  at: Location,
  attribute: ClassAttribute,
  change: (list: string) => string,
): Patch {
  const offset = offsetOf(source, at);
  const element = elements(at.file, source).find((candidate) => candidate.start === offset);
  if (!element) {
    return { ok: false, reason: `no element starts at ${at.line}:${at.column}; the file changed` };
  }
  const out = new MagicString(source);
  const held = element.attributes.find((candidate) => candidate.name === attribute);
  if (!held) {
    // A spread may carry the class, and which one wins depends on its order.
    if (element.spread) {
      return { ok: false, reason: `<${element.name}> spreads props that may set ${attribute}` };
    }
    const list = change("");
    if (list) out.appendLeft(element.nameEnd, ` ${attribute}="${list}"`);
    return { ok: true, code: out.toString() };
  }
  if (held.value?.literal === undefined) {
    return { ok: false, reason: `${attribute} of <${element.name}> is computed, not a literal` };
  }
  const list = change(held.value.literal);
  if (/["{}\\`]/.test(list)) return { ok: false, reason: `"${list}" cannot be a class list` };
  out.overwrite(held.value.start, held.value.end, `"${list}"`);
  return { ok: true, code: out.toString() };
}
