import MagicString from "magic-string";
import type { Rung } from "../protocol.ts";
import { tagAt, type ClassAttribute, type Span } from "./language.ts";
import type { Location } from "./location.ts";
import { refuse, type Refusal } from "./refusal.ts";

// `select` is the offset in `code` of the element a structure edit leaves
// selected, or null when it leaves none. Other edits keep the selection.
// `from` is the offset in the old text of the element the edit moved or
// removed. Without it the selected element is a new one.
export type Patch =
  | { ok: true; code: string; select?: number | null; from?: number; rung?: Rung }
  | Refusal;

// Replaces the text between an element's tags, keeping the whitespace around it.
export function patchText(source: string, at: Location, text: string): Patch {
  const tag = tagAt(source, at);
  if (!tag.ok) return tag;
  if (!tag.text.ok) return tag.text;

  if (/[{}<>]/.test(text)) {
    return refuse("text with { } < or > needs an expression");
  }

  const { start, end, value: old } = tag.text;
  const lead = /^\s*/.exec(old)?.[0] ?? "";
  const trail = old.trim() ? (/\s*$/.exec(old)?.[0] ?? "") : "";

  const out = new MagicString(source);
  if (start === end) out.appendLeft(start, text);
  else out.overwrite(start, end, lead + text.trim() + trail);

  return { ok: true, code: out.toString() };
}

function patchHelper(source: string, strings: Span[], change: (list: string) => string): Patch {
  for (const span of strings) {
    const list = change(span.value);
    if (list === span.value) continue;
    if (/["{}\\`]/.test(list)) return refuse(`"${list}" cannot be a class list`);

    const out = new MagicString(source);
    out.overwrite(span.start, span.end, `"${list}"`);

    return { ok: true, code: out.toString(), rung: "helper" };
  }

  return { ok: true, code: source, rung: "helper" };
}

// Rewrites the class list of the element whose tag starts at `at`.
export function patchClasses(
  source: string,
  at: Location,
  attribute: ClassAttribute,
  change: (list: string) => string,
): Patch {
  const tag = tagAt(source, at);
  if (!tag.ok) return tag;

  const classes = tag.classes(attribute);
  if (!classes.ok) return classes;
  if ("strings" in classes && classes.strings) return patchHelper(source, classes.strings, change);

  const list = change(classes.value);
  if (/["{}\\`]/.test(list)) return refuse(`"${list}" cannot be a class list`);

  const out = new MagicString(source);

  // An empty list has no attribute, so adding a class and removing it again
  // gives back the source.
  if ("insert" in classes) {
    if (list) out.appendLeft(classes.insert, ` ${classes.name}="${list}"`);
  } else if (list) {
    out.overwrite(classes.start, classes.end, `"${list}"`);
  } else {
    const { start, end } = classes.attribute;
    const space = /\s*$/.exec(source.slice(0, start))?.[0].length ?? 0;
    out.remove(start - space, end);
  }

  return { ok: true, code: out.toString() };
}
