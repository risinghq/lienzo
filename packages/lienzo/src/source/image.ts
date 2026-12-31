import { decodeHTMLAttribute } from "entities";
import { familyOf } from "./family.ts";
import { elementAt, type Attribute, type Element } from "./language.ts";
import type { Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { splice, type Put } from "./splice.ts";

export type Size = { width: number; height: number };

// What an image's tag takes from its file.
export type Picture = {
  // The `src` attribute as code.
  src: string;

  // The file's own size, where it states one.
  size?: Size;

  // Whether `src` is an address, which tells an image component no size.
  isAddress?: boolean;

  // Whether Next makes a blurred preview of it.
  blurs?: boolean;
};

// Other files the browser may choose over the `src` of an `<img>`. A component
// makes its own, and its `sizes` says how large the page shows the image.
const CHOICES = new Set(["srcset", "srcSet", "sizes"]);

const named = ({ attributes }: Element, name: string) =>
  attributes.find((attribute) => attribute.name === name);

const isImageTag = ({ name, image }: Element) => name === "img" || image !== undefined;

// A side of an image in pixels, as an attribute.
export const sideIn = (file: string, name: keyof Size, pixels: number) =>
  familyOf(file) === "jsx" ? `${name}={${pixels}}` : `${name}="${pixels}"`;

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

// Whether a component takes its size from somewhere other than its sides.
const isSized = (element: Element) =>
  element.spread ||
  named(element, "fill") !== undefined ||
  named(element, "inferSize") !== undefined ||
  named(element, "layout")?.value?.literal === "fill";

// The sides a component must state beside an address, and does not yet: both, or
// the one that follows from the other.
function missingSides(
  source: string,
  file: string,
  element: Element,
  { size, isAddress }: Picture,
): { ok: true; sides: string[] } | Refusal {
  const width = named(element, "width");
  const height = named(element, "height");
  const isComplete = !isAddress || !element.image || isSized(element) || (width && height);
  if (isComplete) return { ok: true, sides: [] };
  if (!size) return refuse(`the file states no size, which <${element.name}> needs`);

  if (!width && !height) {
    return {
      ok: true,
      sides: [sideIn(file, "width", size.width), sideIn(file, "height", size.height)],
    };
  }

  const stated = numberOf(source, width ?? height);
  if (stated === undefined) {
    return refuse(`code works out one side of this <${element.name}>, which needs both`);
  }

  const side = width
    ? sideIn(file, "height", Math.round((stated * size.height) / size.width))
    : sideIn(file, "width", Math.round((stated * size.width) / size.height));

  return { ok: true, sides: [side] };
}

// The attributes that speak of the old file only.
function outdated({ name, image, attributes }: Element, { blurs }: Picture): Attribute[] {
  if (name === "img") return attributes.filter((one) => CHOICES.has(one.name));
  if (image !== "next") return [];

  return attributes.filter(
    (one) =>
      one.name === "blurDataURL" ||
      (one.name === "placeholder" && one.value?.literal === "blur" && !blurs),
  );
}

const isIn = (inner: Element, outer: Element) =>
  outer.start < inner.start && inner.end <= outer.end;

// The name an attribute states, as `src={hero}` or `src={hero.src}`.
function nameIn(source: string, { value }: Attribute): string | undefined {
  if (!value || value.literal !== undefined) return undefined;

  return /^["'{]\s*([\w$]+)(\.src)?\s*["'}]$/.exec(source.slice(value.start, value.end))?.[1];
}

// Whether code works the `src` out, so that another file in its place would
// lose that code. `isImage` tells of a name the file imports an image under.
function computed(source: string, src: Attribute, isImage: (name: string) => boolean) {
  if (!src.value || src.value.literal !== undefined) return false;
  const name = nameIn(source, src);

  return name === undefined || !isImage(name);
}

// What an attribute states as plain text, its entities read.
const textOf = (attribute: Attribute | undefined) =>
  attribute?.value?.literal === undefined
    ? undefined
    : decodeHTMLAttribute(attribute.value.literal);

// What an image's tag states: its `src` as an address or the name of an import, and
// its `alt`.
export function sourceNamed(
  source: string,
  at: Location,
): { address?: string; name?: string; alt?: string } {
  const found = elementAt(source, at);
  if (!found.ok) return {};
  const src = named(found.element, "src");

  return {
    address: textOf(src),
    name: src && nameIn(source, src),
    alt: textOf(named(found.element, "alt")),
  };
}

const ENTITIES: Record<string, string> = {
  '"': "&quot;",
  "&": "&amp;",
  "{": "&#123;",
  "}": "&#125;",
};

// A text as the value of an attribute, in every template language.
export const quoted = (text: string) => `"${text.replace(/["&{}]/g, (one) => ENTITIES[one]!)}"`;

// States what an image shows, for someone who cannot see it.
export function patchAlt(source: string, at: Location, alt: string): Patch {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { element } = found;
  const { name } = element;
  if (!isImageTag(element)) return refuse(`<${name}> is not an <img>`);
  const old = named(element, "alt");
  if (old?.value && old.value.literal === undefined) {
    return refuse(`code works out the alt of this <${name}>, so its text is not written here`);
  }
  if (!old && element.spread) return refuse(`<${name}> spreads props that may set its alt`);

  const put = old
    ? { start: old.start, end: old.end, text: `alt=${quoted(alt)}` }
    : { start: element.nameEnd, end: element.nameEnd, text: ` alt=${quoted(alt)}` };

  return { ok: true, code: splice(source, [], [put]).code, select: [element.start] };
}

function wrongWith(element: Element, elements: Element[]): Refusal | undefined {
  if (!isImageTag(element)) return refuse(`<${element.name}> is not an <img>`);
  if (elements.some((one) => one.name === "picture" && isIn(element, one))) {
    return refuse(
      `the <picture> around this <${element.name}> names other files, which would still show`,
    );
  }

  return undefined;
}

// Shows another picture in an image's tag, which stays selected.
export function patchImage(
  source: string,
  at: Location,
  picture: Picture,
  isImage: (name: string) => boolean,
): Patch {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const wrong = wrongWith(element, elements);
  if (wrong) return wrong;

  const old = named(element, "src");
  if (old && computed(source, old, isImage)) {
    return refuse(
      `code works out the src of this <${element.name}>, so its file is not written here`,
    );
  }
  if (!old && element.spread) {
    return refuse(`<${element.name}> spreads props that may set its src`);
  }

  const missing = missingSides(source, at.file, element, picture);
  if (!missing.ok) return missing;

  const text = [picture.src, ...missing.sides].join(" ");
  const put = old
    ? { start: old.start, end: old.end, text }
    : { start: element.nameEnd, end: element.nameEnd, text: ` ${text}` };
  const cuts = outdated(element, picture).map(({ start, end }) => ({
    start: source.slice(0, start).trimEnd().length,
    end,
  }));
  const { code } = splice(source, cuts, [put, ...heightPut(source, element, picture.size)]);

  return { ok: true, code, select: [element.start] };
}
