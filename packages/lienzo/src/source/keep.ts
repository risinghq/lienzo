import { baseOf, VARIATION, VERSION } from "../protocol.ts";
import { elementAt, type Attribute, type Element } from "./language.ts";
import type { Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse } from "./refusal.ts";
import { fixedIn, linesOf } from "./structure.ts";

type Cut = { start: number; end: number };

const stated = (element: Element, name: string) =>
  element.attributes.find((attribute) => attribute.name === name)?.value?.literal;

function cutOf(source: string, { start, end }: Attribute): Cut {
  const space = /\s*$/.exec(source.slice(0, start))![0].length;

  return { start: start - space, end };
}

// The source without the cuts, which stand apart from each other.
function without(source: string, cuts: Cut[]): string {
  let code = "";
  let from = 0;

  for (const { start, end } of cuts.toSorted((a, b) => a.start - b.start)) {
    code += source.slice(from, start);
    from = end;
  }

  return code + source.slice(from);
}

// Makes one version of the variation at the location the only one, and selects
// it. The base version is never hidden, so a `hidden` on it is the project's.
export function keepVersion(source: string, at: Location, version: string): Patch {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const variation = stated(found.element, VARIATION);
  if (variation === undefined) {
    return refuse(`<${found.element.name}> has no ${VARIATION} with a plain name`);
  }

  const all = found.elements.filter((element) => stated(element, VARIATION) === variation);
  const kept = all.filter((element) => stated(element, VERSION) === version);
  const others = all.filter((element) => !kept.includes(element));
  if (kept.length === 0) return refuse(`"${variation}" has no version "${version}" in ${at.file}`);

  const fixed = others.map(fixedIn).find((refusal) => refusal !== undefined);
  if (fixed) return fixed;

  const base = baseOf(all.flatMap((element) => stated(element, VERSION) ?? []));
  const marks = [VARIATION, VERSION, ...(version === base ? [] : ["hidden"])];
  const marked = kept.flatMap(({ attributes }) =>
    attributes.filter(({ name }) => marks.includes(name)),
  );

  const cuts = [
    ...others.map((element) => linesOf(source, element) ?? element),
    ...marked.map((attribute) => cutOf(source, attribute)),
  ];
  const before = cuts.filter(({ start }) => start < kept[0]!.start);
  const select = kept[0]!.start - before.reduce((sum, { start, end }) => sum + end - start, 0);

  return { ok: true, code: without(source, cuts), select, from: kept[0]!.start };
}
