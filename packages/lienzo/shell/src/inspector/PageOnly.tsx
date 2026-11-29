import { createResource, For } from "solid-js";
import { ask } from "../state/bridge.ts";
import { layersOf, pageChanges, pathTo } from "../state/layers.ts";
import type { Target } from "../state/selection.ts";

const SEEN = ["display", "width", "height", "color", "background-color", "font-size"];

export function PageOnly(props: { target: Target }) {
  const [values] = createResource(
    () => ({ target: props.target, page: pageChanges() }),
    ({ target }) =>
      ask(target.frame, "computed", { ref: target, properties: SEEN }).catch(() => null),
  );
  const tag = () => pathTo(layersOf(props.target.frame), props.target).at(-1)?.tag ?? "element";

  return (
    <section class="px-3 py-3" data-page-only>
      <div class="font-mono" style={{ "font-size": "13px" }}>
        &lt;{tag()}&gt;
      </div>
      <p class="mt-1 text-muted">
        No line of this project's code renders this element (a library renders it, or the page is
        not part of the project), so it is read-only.
      </p>
      <dl class="mt-2 font-mono" style={{ "font-size": "11px" }}>
        <For each={Object.entries(values.latest ?? {})}>
          {([name, value]) => (
            <div class="flex justify-between gap-2">
              <dt class="text-muted">{name}</dt>
              <dd class="truncate">{value}</dd>
            </div>
          )}
        </For>
      </dl>
    </section>
  );
}
