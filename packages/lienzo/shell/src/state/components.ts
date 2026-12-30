import { createResource, createSignal } from "solid-js";
import type { Usage } from "../../../src/bridge/protocol.ts";
import type { ComponentData, PropData, Result } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { ask } from "./bridge.ts";
import { answered, applyTogether, revision } from "./edits.ts";
import { keyOf, pageChanges } from "./layers.ts";
import { queue } from "./queue.ts";
import { isSame, selected, type Target } from "./selection.ts";
import { setWantedValue, shownValue, type Literal } from "./wanted.ts";

// `depth` counts the components from the element out, the ones without a prop
// included. `began` is how many edits were answered when it was read.
export type Component = Usage & ComponentData & { depth: number; began: number };
type Around = { target: Target; components: Component[]; outdated: boolean };

// Longer than a hot update takes to reach the page after a file is written.
const UPDATE_MS = 800;
// Longer than it takes on a busy machine too: an edit sent before it is refused.
const LONGEST_UPDATE_MS = 5_000;
const RETRY_MS = 50;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const usagesOf = (target: Target) =>
  ask(target.frame, "components", { ref: target }).catch(() => []);

async function componentAt(usage: Usage, depth: number): Promise<Component | undefined> {
  const began = answered();
  const result = await read("component.get", { ...usage });

  return result.ok ? { ...usage, depth, began, ...(result.data as ComponentData) } : undefined;
}

const isSettable = ({ props }: Component) =>
  props.some(({ kind, state }) => kind !== null && state !== "computed");

async function around(target: Target): Promise<Around> {
  const usages = await usagesOf(target);
  const found = await Promise.all(usages.map(componentAt));
  const components = found.filter((component) => component !== undefined);

  return {
    target,
    components: components.filter(({ props }) => props.length > 0),
    outdated: components.length < usages.length,
  };
}

const [found] = createResource(
  () => {
    const target = selected();
    return target?.at ? { target, revision: revision(), page: pageChanges() } : undefined;
  },
  async ({ target }) => {
    const first = await around(target);
    if (!first.outdated) return first;

    await sleep(UPDATE_MS);
    return around(target);
  },
);

// The components around the selected element that have a prop, the nearest
// first. `outdated` when the page still shows some of them as an older
// version of their file, which a memoized component does until it reloads.
export function componentsAround(): Around | undefined {
  const last = found.latest;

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

// Where the component is in the file as it is now. An edit made right after
// another one waits here for the page to draw the first.
async function located(component: Component, target: Target): Promise<Usage> {
  for (
    const deadline = Date.now() + LONGEST_UPDATE_MS;
    Date.now() < deadline;
    await sleep(RETRY_MS)
  ) {
    const usage = (await usagesOf(target))[component.depth];
    const now = usage && (await componentAt(usage, component.depth));
    if (now?.name === component.name) return now;
  }

  return component;
}

const keyOfProp = (target: Target, { depth, name }: Component, prop: string) =>
  `prop ${keyOf(target)} ${depth} ${name} ${prop}`;

export function propValue(component: Component, { name, value }: PropData): Literal {
  const target = selected();

  return target ? shownValue(keyOfProp(target, component, name), value, component.began) : value;
}

// Each edit moves what the next one is to find.
const inOrder = queue();

// The selected element can stand on the line the prop is written on, so it is
// followed to where the edit leaves it.
async function writeProp(
  target: Target,
  component: Component,
  name: string,
  value: string | undefined,
): Promise<Result> {
  const { at, version } = await located(component, target);

  return applyTogether([
    {
      name: "component.set",
      params: { at, name, ...(version && { version }), ...(value !== undefined && { value }) },
    },
  ]);
}

export async function setProp(component: Component, name: string, value: string | undefined) {
  const target = selected();
  if (!target) return;

  await setWantedValue(keyOfProp(target, component, name), value, () =>
    inOrder(() => writeProp(target, component, name, value)),
  );
}
