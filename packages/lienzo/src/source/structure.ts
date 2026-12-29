import { elementAt, type Element } from "./language.ts";
import { offsetOf, positionsIn, type Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { nameLost } from "./region.ts";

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

// The tags that hold the page itself.
export const FRAME = new Set(["html", "head", "body"]);

// Why an element cannot gain or lose a neighbour, if it cannot.
export function fixedIn(element: Element): Refusal | undefined {
  const tag = `<${element.name}>`;

  if (FRAME.has(element.name)) {
    return refuse(`a page has one ${tag}, in a fixed place`);
  }
  if (element.container === undefined) {
    return refuse(`${tag} is a value in code, not one of a list of children`);
  }
  if (element.chain) {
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

// Where a move puts the element: next to the element `to` or inside it as its
// last child, or one place earlier or later among its siblings.
export type Place =
  | { side: "before" | "after" | "inside"; to: Location }
  | { side: "earlier" | "later"; to?: undefined };

// Moves the element and selects it. A move out of a loop or a condition, or
// into one, can change what its code reads, so it refuses then.
export function moveElement(source: string, at: Location, place: Place): Patch {
  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const target = targetOf(source, at.file, element, elements, place);
  if (!target.ok) return target;
  if (target.element.start === element.start) {
    return { ok: true, code: source, select: element.start };
  }

  const slot =
    target.side === "inside"
      ? slotInside(source, target.element, linesOf(source, element) !== undefined)
      : slotBeside(source, target.element, target.side);
  if (!slot.ok) return slot;

  return move(source, element, elements, slot);
}

// The elements that `moveElement` takes as `to`: those the element can go next
// to, and those it can go inside. A new indent can still refuse a move, when
// the element holds text that an indent would change.
export function placesOf(
  source: string,
  at: Location,
): { ok: true; beside: Location[]; inside: Location[] } | Refusal {
  const found = childAt(source, at);
  if (!found.ok) return found;

  const { elements } = found;
  const reads = found.element.reads();
  const position = positionsIn(source);
  const locate = (to: Element) => ({ file: at.file, ...position(to.start) });
  const fits = (to: Element, inside: boolean) =>
    to !== found.element && !misplaced(found.element, elements, to, inside, reads);

  return {
    ok: true,
    beside: elements.filter((to) => !fixedIn(to) && fits(to, false)).map(locate),
    inside: elements.filter((to) => !closed(source, to) && fits(to, true)).map(locate),
  };
}

type Target = { ok: true; element: Element; side: "before" | "after" | "inside" };

const holds = (outer: Element, inner: Element) =>
  outer.start <= inner.start && inner.end <= outer.end;

// Their children are SVG or MathML, where an HTML tag draws nothing.
const FOREIGN = new Set(["svg", "math"]);

// The `<svg>` or `<math>` whose child an element next to this one is, or one
// inside it when `inside` is set.
export function foreignAt(
  element: Element,
  elements: Element[],
  inside: boolean,
): Element | undefined {
  return elements.findLast(
    (each) => FOREIGN.has(each.name) && holds(each, element) && (inside || each !== element),
  );
}

// Why the element would not be the same in the target's list or, when `inside`
// is set, among its children.
function misplaced(
  element: Element,
  elements: Element[],
  to: Element,
  inside: boolean,
  reads = element.reads(),
): Refusal | undefined {
  const tag = `<${element.name}>`;
  if (holds(element, to)) return refuse(`${tag} cannot move into itself`);

  const foreign = foreignAt(to, elements, inside);
  const from = foreignAt(element, elements, false);
  if (foreign !== from) {
    return refuse(`${tag} cannot move into or out of an <${(foreign ?? from)!.name}>`);
  }

  const lost = nameLost(element.region, reads, inside ? (to.inside ?? to.region) : to.region);
  if (lost !== undefined) {
    return refuse(`${tag} uses \`${lost}\`, which the code around its old or new place sets`);
  }

  return undefined;
}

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

  const to = elements.find((each) => each.start === offsetOf(source, place.to));
  if (!to) return refuse(`no element starts at ${place.to.line}:${place.to.column}`);
  if (to === element) return { ok: true, element, side: "before" };

  const inside = place.side === "inside";
  const wrong = (inside ? undefined : fixedIn(to)) ?? misplaced(element, elements, to, inside);
  if (wrong) return wrong;

  return { ok: true, element: to, side: place.side };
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

export function indentOf(source: string, offset: number): string {
  const start = source.lastIndexOf("\n", offset - 1) + 1;

  return /^[ \t]*/.exec(source.slice(start, offset))![0];
}

// A place for one more element: the offset, what parts it from the text before
// and after, and its indent when it gets lines of its own.
export type Slot = { ok: true; at: number; before: string; after: string; indent?: string };

// On lines of its own when the target has them, or else on the target's line,
// parted from it as the target is from its neighbour.
export function slotBeside(source: string, target: Element, side: "before" | "after"): Slot {
  const indent = linesOf(source, target)?.indent;
  const gap = indent === undefined ? spaceOf(source, target).gap : `\n${indent}`;

  return side === "before"
    ? { ok: true, at: target.start, before: "", after: gap, indent }
    : { ok: true, at: target.end, before: gap, after: "", indent };
}

// The step the file indents a child by: the smallest rise from one line to
// the next. Comment lines that start with `*` align to their opener instead.
export function unitOf(source: string): string | undefined {
  let unit: string | undefined;
  let last = "";

  for (const line of source.split("\n")) {
    const trimmed = line.trimStart();
    if (!trimmed || trimmed.startsWith("*")) continue;

    const indent = line.slice(0, line.length - trimmed.length);
    if (indent.length > last.length && indent.startsWith(last)) {
      const rise = indent.slice(last.length);
      if (!unit || rise.length < unit.length) unit = rise;
    }
    last = indent;
  }

  return unit;
}

// Offset of the element's closing tag, when it has one.
function closingOf(source: string, element: Element): number | undefined {
  const close = source.lastIndexOf("</", element.end - 1);
  if (close <= element.start || source[element.end - 1] !== ">") return undefined;

  return source.slice(close + 2, element.end - 1).trim() === element.name ? close : undefined;
}

// Why the element cannot take a child, if it cannot.
export function closed(source: string, element: Element): Refusal | undefined {
  const tag = `<${element.name}>`;
  if (!element.host) {
    return refuse(`${tag} is a component, whose code decides what its children do`);
  }
  if (closingOf(source, element) === undefined) {
    return refuse(`${tag} has no closing tag to hold a child`);
  }

  return undefined;
}

// The place after the element's last child. A closing tag on its own line gets
// the child on a line before it, one indent in. Otherwise the child goes right
// before the closing tag, or, with `onLines` and nothing there yet, on a line
// between the two tags.
export function slotInside(source: string, element: Element, onLines: boolean): Slot | Refusal {
  const wrong = closed(source, element);
  if (wrong) return wrong;

  const close = closingOf(source, element)!;
  const line = source.lastIndexOf("\n", close - 1) + 1;
  const indent = source.slice(line, close);
  const unit = unitOf(source);

  if (line > element.start && unit && /^[ \t]*$/.test(indent)) {
    const child = indent + unit;
    return { ok: true, at: line, before: child, after: "\n", indent: child };
  }

  const lines = linesOf(source, element);
  if (onLines && lines && unit && element.text?.start === close) {
    const child = lines.indent + unit;
    return {
      ok: true,
      at: close,
      before: `\n${child}`,
      after: `\n${lines.indent}`,
      indent: child,
    };
  }

  return { ok: true, at: close, before: "", after: "" };
}

// Takes the element out and puts it in the slot.
function move(source: string, element: Element, elements: Element[], slot: Slot): Patch {
  const from = linesOf(source, element);
  const cut = from ?? spaceOf(source, element);

  let text = source.slice(element.start, element.end);
  if (slot.indent !== undefined) {
    const indent = from?.indent ?? indentOf(source, element.start);
    const shifted = reindent(text, indent, slot.indent, element, elements);
    if (!shifted.ok) return shifted;

    text = shifted.text;
  }

  const { at } = slot;
  const insert = slot.before + text + slot.after;
  const lead = slot.before.length;

  // The slot is never in the element, so it lies wholly before or after the cut.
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
