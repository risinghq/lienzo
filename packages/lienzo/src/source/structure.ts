import { elementAt, type Element } from "./language.ts";
import { offsetOf, type Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { nameLost } from "./region.ts";
import { rowOf, splice, type Put } from "./splice.ts";

type Span = { start: number; end: number };

// The lines an element fills when nothing else stands on them, and their
// indent. Such an element is removed with its lines, and a copy of it gets
// lines of its own.
type Lines = Span & { indent: string };

export function linesOf(source: string, span: Span): Lines | undefined {
  const start = source.lastIndexOf("\n", span.start - 1) + 1;
  const indent = source.slice(start, span.start);
  if (!/^[ \t]*$/.test(indent)) return undefined;

  const newline = source.indexOf("\n", span.end);
  const end = newline < 0 ? source.length : newline;
  if (!/^[ \t]*$/.test(source.slice(span.end, end))) return undefined;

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

// Elements of one file that an edit takes together, in source order, and every
// element of the file.
export type Chosen = { ok: true; chosen: Element[]; elements: Element[] };

// The elements at the locations. One inside another goes with it.
export function chosenAt(source: string, places: Location[]): Chosen | Refusal {
  const found = new Set<Element>();
  let elements: Element[] = [];

  for (const at of places) {
    const one = elementAt(source, at);
    if (!one.ok) return one;

    found.add(one.element);
    elements = one.elements;
  }

  const chosen = elements.filter(
    (element) =>
      found.has(element) && ![...found].some((one) => one !== element && holds(one, element)),
  );

  return { ok: true, chosen, elements };
}

// `chosenAt` for elements that all stand among siblings, as `childAt` asks.
export function childrenAt(source: string, places: Location[]): Chosen | Refusal {
  const found = chosenAt(source, places);
  if (!found.ok) return found;

  return found.chosen.map(fixedIn).find((refusal) => refusal !== undefined) ?? found;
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

export function removeElements(source: string, places: Location[]): Patch {
  const found = childrenAt(source, places);
  if (!found.ok) return found;

  const { chosen } = found;
  const cuts = chosen.map((element) => linesOf(source, element) ?? element);

  return {
    ok: true,
    code: splice(source, cuts).code,
    select: [],
    traces: chosen.map(({ start }) => ({ from: start })),
  };
}

// Where a move puts elements: next to the element `to` of the same file or
// inside it as its last children, or one place earlier or later among their
// siblings.
export type Place =
  | { side: "before" | "after" | "inside"; to: Location }
  | { side: "earlier" | "later"; to?: undefined };

// Moves the elements, which end up next to each other in source order, and
// selects them. A move out of a loop or a condition, or into one, can change what
// their code reads, so it refuses then.
export function moveElements(source: string, places: Location[], place: Place): Patch {
  const found = childrenAt(source, places);
  if (!found.ok) return found;

  const target = targetOf(source, found, place);
  if (!target.ok) return target;

  const { chosen } = found;
  if (chosen.includes(target.element)) {
    return { ok: true, code: source, select: chosen.map(({ start }) => start) };
  }

  return carry(source, found, target, "move");
}

// Puts copies of the elements at the place and selects them. Next to one of the
// elements itself is a place too.
export function copyElements(source: string, places: Location[], place: Place): Patch {
  const found = childrenAt(source, places);
  if (!found.ok) return found;

  const target = targetOf(source, found, place);
  if (!target.ok) return target;

  return carry(source, found, target, "copy");
}

// Where the elements start that another can go next to, and those it can go
// inside.
export type Places = { beside: number[]; inside: number[] };

// The elements that `moveElements` takes as `to`. A new indent can still refuse
// a move, when an element holds text that an indent would change.
export function placesOf(source: string, places: Location[]): ({ ok: true } & Places) | Refusal {
  const found = childrenAt(source, places);
  if (!found.ok) return found;

  const { chosen, elements } = found;
  const moved = chosen.map((element) => ({ element, reads: element.reads() }));
  const start = (to: Element) => to.start;
  const fits = (to: Element, inside: boolean) =>
    moved.every(({ element, reads }) => !misplaced(element, elements, to, inside, reads));

  return {
    ok: true,
    beside: elements.filter((to) => !fixedIn(to) && fits(to, false)).map(start),
    inside: elements.filter((to) => !closed(source, to) && fits(to, true)).map(start),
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
export function misplaced(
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

// Past the sibling before the first of the elements, or after the last.
function steppedPast({ chosen, elements }: Chosen, side: "earlier" | "later"): Target | Refusal {
  const element = side === "earlier" ? chosen[0]! : chosen.at(-1)!;
  if (chosen.some(({ container }) => container !== element.container)) {
    return refuse("the elements are not siblings, so they have no order to change");
  }

  const siblings = elements.filter(({ container }) => container === element.container);
  const neighbour = siblings[siblings.indexOf(element) + (side === "earlier" ? -1 : 1)];
  if (!neighbour) {
    const end = side === "earlier" ? "first" : "last";
    return refuse(`<${element.name}> is already the ${end} of its siblings`);
  }

  return (
    fixedIn(neighbour) ?? {
      ok: true,
      element: neighbour,
      side: side === "earlier" ? "before" : "after",
    }
  );
}

function targetOf(source: string, found: Chosen, place: Place): Target | Refusal {
  if (place.to === undefined) return steppedPast(found, place.side);

  const { chosen, elements } = found;
  const to = elements.find((each) => each.start === offsetOf(source, place.to));
  if (!to) return refuse(`no element starts at ${place.to.line}:${place.to.column}`);

  const inside = place.side === "inside";
  if (!inside && chosen.includes(to)) return { ok: true, element: to, side: place.side };

  const wrongs = chosen.map((element) => misplaced(element, elements, to, inside));
  const wrong = (inside ? undefined : fixedIn(to)) ?? wrongs.find((one) => one !== undefined);

  return wrong ?? { ok: true, element: to, side: place.side };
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
function spaceOf(source: string, element: Span): Span & { gap: string } {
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

// The spans that take the elements out, with the lines they fill or the blank
// that parted them. Neighbours that fill a line only together take it too.
export function cutsOf(source: string, elements: Element[]): Span[] {
  const cuts: Span[] = [];

  for (const element of elements) {
    const { start, end } = linesOf(source, element) ?? spaceOf(source, element);
    const last = cuts.at(-1);
    if (last && start < last.end) last.end = Math.max(last.end, end);
    else cuts.push({ start, end });
  }

  return cuts.map((cut) => linesOf(source, cut) ?? cut);
}

// The elements' texts at the indent, or as they are without one.
export function textsAt(
  source: string,
  { chosen, elements }: Chosen,
  indent: string | undefined,
): { ok: true; texts: string[] } | Refusal {
  const texts: string[] = [];

  for (const element of chosen) {
    const text = source.slice(element.start, element.end);
    const own = linesOf(source, element)?.indent ?? indentOf(source, element.start);
    const shifted = reindent(text, own, indent ?? own, element, elements);
    if (!shifted.ok) return shifted;

    texts.push(shifted.text);
  }

  return { ok: true, texts };
}

// What parts elements that stand next to each other: a line each, or the blank
// the first of them has beside it.
export const gapOf = (source: string, first: Element, indent: string | undefined) =>
  indent === undefined ? spaceOf(source, first).gap : `\n${indent}`;

// Puts the elements, or copies of them, at the target.
function carry(source: string, found: Chosen, target: Target, how: "move" | "copy"): Patch {
  const { chosen } = found;
  const onLines = linesOf(source, chosen[0]!) !== undefined;
  const slot =
    target.side === "inside"
      ? slotInside(source, target.element, onLines)
      : slotBeside(source, target.element, target.side);
  if (!slot.ok) return slot;

  const written = textsAt(source, found, slot.indent);
  if (!written.ok) return written;

  const row = rowOf(written.texts, gapOf(source, chosen[0]!, slot.indent));
  const put = { start: slot.at, end: slot.at, text: slot.before + row.text + slot.after };
  const { code, starts } = splice(source, how === "move" ? cutsOf(source, chosen) : [], [put]);
  const select = row.starts.map((start) => starts[0]! + slot.before.length + start);

  return {
    ok: true,
    code,
    select,
    traces: chosen.map(({ start }, index) => ({
      ...(how === "move" && { from: start }),
      to: select[index]!,
    })),
  };
}

// Copies of siblings go after the last of them, and the copies are selected.
export function duplicateElements(source: string, places: Location[]): Patch {
  const found = childrenAt(source, places);
  if (!found.ok) return found;

  const families = Map.groupBy(found.chosen, ({ container }) => container);
  const copies = [...families.values()].map((siblings) => {
    const slot = slotBeside(source, siblings.at(-1)!, "after");
    const texts = siblings.map(({ start, end }) => source.slice(start, end));
    const row = rowOf(texts, slot.before);
    const put: Put = { start: slot.at, end: slot.at, text: slot.before + row.text };

    return { put, starts: row.starts.map((start) => slot.before.length + start) };
  });

  const { code, starts } = splice(
    source,
    [],
    copies.map(({ put }) => put),
  );
  const select = copies.flatMap((copy, index) =>
    copy.starts.map((start) => starts[index]! + start),
  );

  return { ok: true, code, select };
}
