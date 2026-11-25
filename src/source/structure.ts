import { elementAt, type Element } from "./language.ts";
import type { Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";

// The lines an element fills when nothing else stands on them, and their
// indent. Such an element is removed with its lines, and a copy of it gets
// lines of its own.
type Lines = { start: number; end: number; indent: string };

function linesOf(source: string, element: Element): Lines | undefined {
  const start = source.lastIndexOf("\n", element.start - 1) + 1;
  const indent = source.slice(start, element.start);
  if (!/^[ \t]*$/.test(indent)) return undefined;

  const newline = source.indexOf("\n", element.end);
  const end = newline < 0 ? source.length : newline;
  if (!/^[ \t]*$/.test(source.slice(element.end, end))) return undefined;

  return { start, end: newline < 0 ? end : end + 1, indent };
}

// The element at the location, when it stands among siblings, so adding or
// taking one leaves the code whole.
function childAt(source: string, at: Location): { ok: true; element: Element } | Refusal {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { element } = found;
  const tag = `<${element.name}>`;

  if (element.container === undefined) {
    return refuse(`${tag} is a value in code, not one of a list of children`);
  }
  if (element.chained) {
    return refuse(`${tag} is part of a v-if chain, whose order the template fixes`);
  }

  return { ok: true, element };
}

export function removeElement(source: string, at: Location): Patch {
  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element } = found;
  const { start, end } = linesOf(source, element) ?? element;

  return { ok: true, code: source.slice(0, start) + source.slice(end), select: null };
}

// The copy goes right after the element and is selected.
export function duplicateElement(source: string, at: Location): Patch {
  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element } = found;
  const copy = source.slice(element.start, element.end);
  const lines = linesOf(source, element);
  const gap = lines ? `\n${lines.indent}` : "";

  return {
    ok: true,
    code: source.slice(0, element.end) + gap + copy + source.slice(element.end),
    select: element.end + gap.length,
  };
}
