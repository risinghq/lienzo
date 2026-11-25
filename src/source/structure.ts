import { elementAt, type Element } from "./language.ts";
import type { Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";

// The lines an element fills when nothing else stands on them, and their
// indent. Such an element is removed with its lines, and a copy of it gets
// lines of its own.
type Lines = { start: number; end: number; indent: string };

export function linesOf(source: string, element: Element): Lines | undefined {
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
export function childAt(
  source: string,
  at: Location,
): { ok: true; element: Element; elements: Element[] } | Refusal {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const fixed = fixedIn(found.element);
  if (fixed) return fixed;

  return { ok: true, element: found.element, elements: found.elements };
}

// Why an element cannot gain or lose a neighbour, if it cannot.
function fixedIn(element: Element): Refusal | undefined {
  const tag = `<${element.name}>`;

  if (element.container === undefined) {
    return refuse(`${tag} is a value in code, not one of a list of children`);
  }
  if (element.chained) {
    return refuse(`${tag} is part of a v-if chain, whose order the template fixes`);
  }

  return undefined;
}

export function removeElement(source: string, at: Location): Patch {
  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element } = found;
  const { start, end } = linesOf(source, element) ?? element;

  return { ok: true, code: source.slice(0, start) + source.slice(end), select: null };
}

// Where a move puts the element: next to a sibling `to`, or one place earlier
// or later among its siblings.
export type Place =
  | { side: "before" | "after"; to: Location }
  | { side: "earlier" | "later"; to?: undefined };

// Moves the element among the siblings it stands with, and selects it. A
// move into another list could take it out of the scope its code reads, as
// out of a loop, so it stays within its list.
export function moveElement(source: string, at: Location, place: Place): Patch {
  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const target = targetOf(source, at.file, element, elements, place);
  if (!target.ok) return target;
  if (target.element.start === element.start) {
    return { ok: true, code: source, select: element.start };
  }

  return move(source, element, elements, target.element, target.side);
}

type Target = { ok: true; element: Element; side: "before" | "after" };

function targetOf(
  source: string,
  file: string,
  element: Element,
  elements: Element[],
  place: Place,
): Target | Refusal {
  const siblings = elements.filter((each) => each.container === element.container);
  const tag = `<${element.name}>`;

  if (place.to === undefined) {
    const index = siblings.indexOf(element);
    const neighbour = siblings[place.side === "earlier" ? index - 1 : index + 1];
    if (!neighbour) {
      return refuse(
        `${tag} is already the ${place.side === "earlier" ? "first" : "last"} of its siblings`,
      );
    }

    const fixed = fixedIn(neighbour);
    if (fixed) return fixed;

    return { ok: true, element: neighbour, side: place.side === "earlier" ? "before" : "after" };
  }

  if (place.to.file !== file) {
    return refuse(`${tag} moves within its file; ${place.to.file} is another`);
  }

  const to = elementAt(source, place.to);
  if (!to.ok) return to;

  const fixed = fixedIn(to.element);
  if (fixed) return fixed;

  if (to.element.container !== element.container) {
    return refuse(
      `<${to.element.name}> is not a sibling of ${tag}; an element moves within its list`,
    );
  }

  return { ok: true, element: to.element, side: place.side };
}

// Tags whose text the page shows as written, so a new indent changes it.
const VERBATIM = new Set(["pre", "textarea"]);

// The element's text at the indent of the lines it moves to. A line indented
// less than the tag, a template literal, or a verbatim tag inside would change
// what the code says, so they refuse.
export function reindent(
  text: string,
  from: string,
  to: string,
  element: Element,
  elements: Element[],
): { ok: true; text: string } | Refusal {
  if (from === to || !text.includes("\n")) return { ok: true, text };

  const tag = `<${element.name}>`;
  const verbatim = elements.find(
    (each) => each.start > element.start && each.end <= element.end && VERBATIM.has(each.name),
  );
  if (verbatim) {
    return refuse(`${tag} holds a <${verbatim.name}>, whose text a new indent would change`);
  }
  if (text.includes("`")) {
    return refuse(`${tag} holds a template literal, whose text a new indent would change`);
  }

  const [first, ...rest] = text.split("\n");
  const shifted = rest.map((line) => {
    if (!line.trim()) return line;
    return line.startsWith(from) ? to + line.slice(from.length) : undefined;
  });
  if (shifted.includes(undefined)) return refuse(`${tag} has a line indented less than its tag`);

  return { ok: true, text: [first, ...shifted].join("\n") };
}

// The blanks that part an element from what shares its line, and the span an
// element takes out with them: those after it, or else those before it. The
// line's indent is not one of them.
function spaceOf(source: string, element: Element): { start: number; end: number; gap: string } {
  const after = /^[ \t]*/.exec(source.slice(element.end))![0];
  const next = source[element.end + after.length];
  if (after && next !== undefined && next !== "\n") {
    return { start: element.start, end: element.end + after.length, gap: after };
  }

  const before = /[ \t]*$/.exec(source.slice(0, element.start))![0];
  const previous = source[element.start - before.length - 1];
  if (before && previous !== undefined && previous !== "\n") {
    return { start: element.start - before.length, end: element.end, gap: before };
  }

  return { start: element.start, end: element.end, gap: "" };
}

function indentOf(source: string, offset: number): string {
  const start = source.lastIndexOf("\n", offset - 1) + 1;

  return /^[ \t]*/.exec(source.slice(start, offset))![0];
}

// Takes the element out and puts it next to the target: on lines of its own
// when the target has them, or else on the target's line, parted from it as
// the target is from its neighbour.
function move(
  source: string,
  element: Element,
  elements: Element[],
  target: Element,
  side: "before" | "after",
): Patch {
  const from = linesOf(source, element);
  const onto = linesOf(source, target);
  const cut = from ?? spaceOf(source, element);

  let text = source.slice(element.start, element.end);
  let gap = spaceOf(source, target).gap;

  if (onto) {
    const indent = from?.indent ?? indentOf(source, element.start);
    const shifted = reindent(text, indent, onto.indent, element, elements);
    if (!shifted.ok) return shifted;

    text = shifted.text;
    gap = `\n${onto.indent}`;
  }

  const at = side === "before" ? target.start : target.end;
  const insert = side === "before" ? text + gap : gap + text;
  const lead = side === "before" ? 0 : gap.length;

  // Siblings never overlap, so the insert lies wholly before or after the cut.
  if (at <= cut.start) {
    return {
      ok: true,
      code: source.slice(0, at) + insert + source.slice(at, cut.start) + source.slice(cut.end),
      select: at + lead,
    };
  }

  return {
    ok: true,
    code: source.slice(0, cut.start) + source.slice(cut.end, at) + insert + source.slice(at),
    select: at - (cut.end - cut.start) + lead,
  };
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
