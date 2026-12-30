import { elementAt, type Attribute, type Element } from "./language.ts";
import type { Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { splice, type Put } from "./splice.ts";

export type Size = { width: number; height: number };

// What an `<img>` takes from its file: the `src` attribute as code, and the
// file's own size where it states one.
export type Picture = { src: string; size?: Size };

// Other files the browser may choose over `src`.
const CHOICES = new Set(["srcset", "srcSet", "sizes"]);

const named = ({ attributes }: Element, name: string) =>
  attributes.find((attribute) => attribute.name === name);

// The number an attribute states, as `width="400"` or `width={400}`.
function numberOf(source: string, attribute: Attribute | undefined): number | undefined {
  if (!attribute?.value) return undefined;
  const written = source.slice(attribute.value.start, attribute.value.end);
  const digits = /^["'{]?\s*(\d+)\s*["'}]?$/.exec(written)?.[1];

  return digits === undefined ? undefined : Number(digits);
}

// The width stays, since it says how large the page shows the picture, and the
// height follows the new file's shape.
function heightPut(source: string, element: Element, size: Size | undefined): Put[] {
  const width = numberOf(source, named(element, "width"));
  const height = named(element, "height");
  const before = numberOf(source, height);
  if (!size || width === undefined || before === undefined) return [];

  const { start, end } = height!.value!;
  const after = Math.round((width * size.height) / size.width);

  return [{ start, end, text: source.slice(start, end).replace(String(before), String(after)) }];
}

const isIn = (inner: Element, outer: Element) =>
  outer.start < inner.start && inner.end <= outer.end;

// Whether code works the `src` out, so that another file in its place would
// lose that code. `isImage` tells of a name the file imports an image under.
function computed(source: string, src: Attribute, isImage: (name: string) => boolean) {
  if (!src.value || src.value.literal !== undefined) return false;
  const written = source.slice(src.value.start, src.value.end);
  const name = /^["'{]\s*([\w$]+)(\.src)?\s*["'}]$/.exec(written)?.[1];

  return name === undefined || !isImage(name);
}

function wrongWith(element: Element, elements: Element[]): Refusal | undefined {
  if (element.name !== "img") return refuse(`<${element.name}> is not an <img>`);
  if (elements.some((one) => one.name === "picture" && isIn(element, one))) {
    return refuse("the <picture> around this <img> names other files, which would still show");
  }

  return undefined;
}

// Shows another picture in an `<img>`, which stays selected.
export function patchImage(
  source: string,
  at: Location,
  { src, size }: Picture,
  isImage: (name: string) => boolean,
): Patch {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const wrong = wrongWith(element, elements);
  if (wrong) return wrong;

  const old = named(element, "src");
  if (old && computed(source, old, isImage)) {
    return refuse("code works out the src of this <img>, so its file is not written here");
  }
  if (!old && element.spread) return refuse("<img> spreads props that may set its src");

  const put = old
    ? { start: old.start, end: old.end, text: src }
    : { start: element.nameEnd, end: element.nameEnd, text: ` ${src}` };
  const cuts = element.attributes
    .filter(({ name }) => CHOICES.has(name))
    .map(({ start, end }) => ({ start: source.slice(0, start).trimEnd().length, end }));
  const { code } = splice(source, cuts, [put, ...heightPut(source, element, size)]);

  return { ok: true, code, select: [element.start] };
}
