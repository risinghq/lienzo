import { createSignal } from "solid-js";
import { SIDES, type Side } from "../../lib/spacing.ts";
import { createAnswer } from "../lib/answer.ts";
import { ask } from "../frames/bridge.ts";
import { pageChanges } from "../frames/layers.ts";
import { detail } from "./read.ts";
import { addresses, isSame, selected, selection, type Target } from "../frames/selection.ts";
import { spacing } from "./spacing.ts";

// What a design keeps equal stays equal when one part of it is edited: the two
// sides of a box, and the elements that do the same job beside it.

type Apart = { sides?: boolean; element?: boolean };

// What the user set apart, on the element it was chosen for.
const [chosen, setChosen] = createSignal<Apart & { at: string }>();

const apart = (): Apart => (chosen()?.at === selected()?.at ? (chosen() ?? {}) : {});

function setApart(next: Apart) {
  const at = selected()?.at;
  setChosen(at ? { ...apart(), ...next, at } : undefined);
}

export const areSidesApart = () => apart().sides === true;
export const setSidesApart = (on: boolean) => setApart({ sides: on });

export const isAlone = () => apart().element === true;
export const setIsAlone = (on: boolean) => setApart({ element: on });

const answer = createAnswer(() => {
  pageChanges();
  const target = selected();
  if (!target?.at || selection().length > 1) return undefined;

  return ask(target.frame, "alike", { ref: target }).then((refs) => ({
    target,
    others: refs.map((ref): Target => ({ frame: target.frame, ...ref })),
  }));
});

// The elements like the selected one that an edit of it does not reach by
// itself. A rule of a stylesheet already names its group.
export function alike(): Target[] {
  const last = answer();
  if (!last || !isSame(last.target, selected()) || selection().length > 1) return [];

  return detail()?.style?.source === "tailwind" ? last.others : [];
}

// The properties that give a group its shape. A colour tells one of a group
// from the rest, and a margin or a size places one.
const SHAPE =
  /^(padding(-\w+)?|((row|column)-)?gap|border-([a-z-]+-)?(radius|width)|font-(size|weight)|line-height|letter-spacing)$/;

// The other elements that an edit of these properties changes too.
export function following(properties: string[], alone = isAlone()): Target[] {
  const isShape = properties.length > 0 && properties.every((property) => SHAPE.test(property));

  return isShape && !alone ? alike() : [];
}

// The addresses that an edit of these properties changes.
export const reachOf = (properties: string[], alone = isAlone()): string[] => [
  ...addresses(),
  ...following(properties, alone).map(({ at }) => at),
];

const FACING: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };

type Padding = { property: string; value: number };

// The padding across from this one, in px.
export function facing(property: string): Padding | undefined {
  const side = SIDES.find((one) => property === `padding-${one}`);
  const sizes = spacing();
  if (!side || !sizes) return undefined;

  return { property: `padding-${FACING[side]}`, value: sizes.padding[FACING[side]] };
}

// The properties that take a value given to one of them. Sides that differ were
// made to, so each goes on its own.
export function evenly(property: string): string[] {
  const other = facing(property);
  if (!other || areSidesApart()) return [property];

  return facing(other.property)?.value === other.value ? [property, other.property] : [property];
}
