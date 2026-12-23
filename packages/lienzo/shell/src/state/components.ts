import { createResource, createSignal } from "solid-js";
import type { Usage } from "../../../src/bridge/protocol.ts";
import type { ComponentData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { ask } from "./bridge.ts";
import { applyTogether, revision } from "./edits.ts";
import { pageChanges } from "./layers.ts";
import { isSame, selected, type Target } from "./selection.ts";

// `depth` counts the components from the element out, the ones without a prop
// to set included.
export type Component = Usage & ComponentData & { depth: number };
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
  const result = await read("component.get", { ...usage });

  return result.ok ? { ...usage, depth, ...(result.data as ComponentData) } : undefined;
}

const isSettable = ({ props }: Component) =>
  props.some(({ kind, state }) => kind !== null && state !== "computed");

async function around(target: Target): Promise<Around> {
  const usages = await usagesOf(target);
  const found = await Promise.all(usages.map(componentAt));
  const components = found.filter((component) => component !== undefined);

  return {
    target,
    components: components.filter(isSettable),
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

// The components around the selected element that have a prop to set, the
// nearest first. `outdated` when the page still shows some of them as an older
// version of their file, which a memoized component does until it reloads.
export function componentsAround(): Around | undefined {
  const last = found.latest;

  return last && isSame(last.target, selected()) ? last : undefined;
}

const [chosen, setChosen] = createSignal<{ target: Target; index: number }>();

export function chosenComponent(): number {
  const held = chosen();
  const count = componentsAround()?.components.length ?? 0;

  return held && isSame(held.target, selected()) && held.index < count ? held.index : 0;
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

// The selected element can stand on the line the prop is written on, so it is
// followed to where the edit leaves it.
export async function setProp(component: Component, name: string, value: string | undefined) {
  const target = selected();
  if (!target) return;

  const { at, version } = await located(component, target);
  await applyTogether([
    {
      name: "component.set",
      params: { at, name, ...(version && { version }), ...(value !== undefined && { value }) },
    },
  ]);
}
