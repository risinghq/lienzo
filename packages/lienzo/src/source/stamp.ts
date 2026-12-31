import path from "node:path";
import MagicString, { type SourceMap } from "magic-string";
import { ATTRIBUTE, USAGE, VUE_USAGE } from "../protocol.ts";
import type { Element, Language } from "./language.ts";
import { formatLocation, positionsIn, type Position } from "./location.ts";

// Vue's own tags draw no component, or pass what they hold through.
const VUE_TAGS = /^(slot|template|component|keep-?alive|transition(-?group)?|teleport|suspense)$/i;

const isVueComponent = ({ name, attributes }: Element) =>
  !VUE_TAGS.test(name) && !attributes.some((one) => /^:?(ref|is)$/.test(one.name));

// Gives the address to mark an element with, from the offset of its tag.
export type Addresses = (offset: number) => string;

// The addresses of a file whose elements nothing follows through edits.
export function locationsIn(file: string, source: string): Addresses {
  const position = positionsIn(source);

  return (offset) => formatLocation({ file, ...position(offset) });
}

type Mark = { at: number; text: string };

// A component gets no attribute, since it may pass an unknown prop on to the
// page.
//
// For React its tag carries the address under a symbol, which React keeps on
// the component and never writes to the page. It goes last: a spread before it
// may carry the mark of the component around, and React needs `key` before a
// spread.
//
// For Vue the mark is a `ref_key`. Vue reads that prop only beside a `ref`,
// keeps it on the component and never writes it to the page. A component with a
// `ref` gets one from the compiler, so it carries no mark.
function usageMark(
  element: Element,
  address: Addresses,
  usages: "react" | "vue" | undefined,
): Mark | undefined {
  const { start, nameEnd, attributesEnd } = element;

  if (usages === "vue" && isVueComponent(element)) {
    return { at: nameEnd, text: ` ${VUE_USAGE}="${address(start)}"` };
  }
  if (usages === "react" && attributesEnd !== undefined) {
    const usage = JSON.stringify(address(start));
    return { at: attributesEnd, text: ` {...{[Symbol.for("${USAGE}")]: ${usage}}}` };
  }

  return undefined;
}

// A framework's image component gets both marks: it passes the attribute on to
// its `<img>`, which is the node a person selects.
function marksOf(
  element: Element,
  address: Addresses,
  usages: "react" | "vue" | undefined,
): Mark[] {
  const { host, image, start, nameEnd } = element;
  const own = { at: nameEnd, text: ` ${ATTRIBUTE}="${address(start)}"` };
  if (host) return [own];

  const usage = usageMark(element, address, usages);

  return [...(image ? [own] : []), ...(usage ? [usage] : [])];
}

// A component a file exports with no name, which Solid's hot updates pass over:
// the page would keep showing the code before the edit.
const NAMELESS = /^export default (?:async )?function(?=\s*\()/gm;
const NAME = " DefaultExport$";

const namesIn = (source: string): Mark[] =>
  [...source.matchAll(NAMELESS)].map(({ index, 0: text }) => ({
    at: index + text.length,
    text: NAME,
  }));

// A component's tag where the stamped code holds it, and its address.
export type Tag = Position & { at: string };

// The marks add no line, so a tag only moves right, by those before it on its
// line.
function tagsIn(source: string, elements: Element[], marks: Mark[], address: Addresses): Tag[] {
  const position = positionsIn(source);

  return elements
    .filter(({ host }) => !host)
    .map(({ start }) => {
      const { line, column } = position(start);
      const before = marks.filter(({ at }) => at > start - column && at <= start);
      const added = before.reduce((sum, { text }) => sum + text.length, 0);

      return { line, column: column + added, at: address(start) };
    });
}

export type Stamped = { code: string; map: SourceMap; tags: () => Tag[] };

// Marks each element the browser draws with its address, so a node on the page
// leads back to the source that made it, and with `usages` each component.
// `named` gives a nameless default export a name.
// Returns nothing for a file with nothing to mark, and throws on a syntax
// error.
export function stamp(
  language: Language,
  file: string,
  source: string,
  {
    usages,
    named = false,
    address = locationsIn(file, source),
  }: { usages?: "react" | "vue"; named?: boolean; address?: Addresses } = {},
): Stamped | undefined {
  const elements = language.elements(file, source);
  const marks = elements.flatMap((element) => marksOf(element, address, usages));
  if (marks.length === 0) return undefined;
  if (named) marks.push(...namesIn(source));

  const out = new MagicString(source);
  for (const { at, text } of marks) out.appendLeft(at, text);

  // Vite resolves a map's source beside the module, so it gets the bare name.
  const map = out.generateMap({ hires: true, source: path.basename(file), includeContent: true });

  return {
    code: out.toString(),
    map,
    tags: () => tagsIn(source, elements, marks, address),
  };
}
