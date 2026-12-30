import MagicString from "magic-string";
import { elementAt } from "./language.ts";
import type { Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse } from "./refusal.ts";

const NAME = /^[A-Za-z_][\w:.-]*$/;
const UNSAFE = /["{}\\`<>]/;

const isComputed = (name: string, tag: string) =>
  refuse(`${name} of <${tag}> is computed, not a literal`);

// Sets an attribute to a string the source states outright. An attribute whose
// value is an expression, or that a spread may also set, is not overwritten.
// With no value the attribute goes.
export function patchProp(
  source: string,
  at: Location,
  name: string,
  value: string | undefined,
): Patch {
  if (!NAME.test(name)) return refuse(`"${name}" is not an attribute name`);
  if (value !== undefined && UNSAFE.test(value))
    return refuse(`"${value}" needs an expression, not a quoted value`);

  const found = elementAt(source, at);
  if (!found.ok) return found;
  const { element } = found;

  const held = element.attributes.filter((attribute) => attribute.name === name);
  const stated = held.find((attribute) => attribute.value?.literal !== undefined) ?? held[0];
  const out = new MagicString(source);

  if (value === undefined) {
    if (!stated) return { ok: true, code: source };
    if (stated.value && stated.value.literal === undefined) return isComputed(name, element.name);
    out.remove(source.slice(0, stated.start).trimEnd().length, stated.end);
  } else if (!stated) {
    if (element.spread) return refuse(`<${element.name}> spreads props that may set ${name}`);
    out.appendLeft(element.nameEnd, ` ${name}="${value}"`);
  } else if (!stated.value) {
    out.appendLeft(stated.end, `="${value}"`);
  } else if (stated.value.literal === undefined) {
    return isComputed(name, element.name);
  } else {
    out.overwrite(stated.value.start, stated.value.end, `"${value}"`);
  }

  return { ok: true, code: out.toString() };
}
