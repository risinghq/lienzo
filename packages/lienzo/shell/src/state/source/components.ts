import { createSignal } from "solid-js";
import type { Usage } from "../../../../src/bridge/protocol.ts";
import type { ComponentData, PropData } from "../../../../src/protocol.ts";
import { read } from "../../api.ts";
import { createAnswer } from "../lib/answer.ts";
import { ask } from "../frames/bridge.ts";
import { answered, apply, revision } from "./edits.ts";
import { keyOf, pageChanges } from "../frames/layers.ts";
import { isSame, selected, type Target } from "../frames/selection.ts";
import { setWantedValue, shownValue, type Literal } from "./wanted.ts";

// `depth` counts the components from the element out, the ones without a prop
// included. `began` is how many edits were answered when it was read.
export type Component = ComponentData & { depth: number; began: number };
type Around = { target: Target; components: Component[] };

const usagesOf = (target: Target) =>
  ask(target.frame, "components", { ref: target }).catch(() => []);

async function componentAt({ at }: Usage, depth: number): Promise<Component | undefined> {
  const began = answered();
  const result = await read("component.get", { at });

  return result.ok ? { depth, began, ...(result.data as ComponentData) } : undefined;
}

const isSettable = ({ props }: Component) =>
  props.some(({ kind, state }) => kind !== null && state !== "computed");

async function around(target: Target): Promise<Around> {
  const usages = await usagesOf(target);
  const found = await Promise.all(usages.map(componentAt));
  const components = found.filter((component) => component !== undefined);

  return { target, components: components.filter(({ props }) => props.length > 0) };
}

const found = createAnswer(() => {
  revision();
  pageChanges();
  const target = selected();

  return target?.at ? around(target) : undefined;
});

// The components around the selected element that have a prop, the nearest
// first.
export function componentsAround(): Around | undefined {
  const last = found();

  return last && isSame(last.target, selected()) ? last : undefined;
}

const [chosen, setChosen] = createSignal<{ target: Target; index: number }>();

// The one the person chose, else the nearest with a prop to set.
export function chosenComponent(): number {
  const held = chosen();
  const components = componentsAround()?.components ?? [];
  if (held && isSame(held.target, selected()) && held.index < components.length) return held.index;

  return Math.max(0, components.findIndex(isSettable));
}

export function chooseComponent(index: number) {
  const target = selected();
  if (target) setChosen({ target, index });
}

const keyOfProp = (target: Target, { depth, name }: Component, prop: string) =>
  `prop ${keyOf(target)} ${depth} ${name} ${prop}`;

export function propValue(component: Component, { name, value }: PropData): Literal {
  const target = selected();

  return target ? shownValue(keyOfProp(target, component, name), value, component.began) : value;
}

export async function setProp(component: Component, name: string, value: string | undefined) {
  const target = selected();
  if (!target) return;

  const params = { at: component.at, name, ...(value !== undefined && { value }) };
  await setWantedValue(keyOfProp(target, component, name), value, () =>
    apply("component.set", params),
  );
}
