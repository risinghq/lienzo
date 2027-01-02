import { For } from "solid-js";
import { createAnswer } from "../state/lib/answer.ts";
import { ask } from "../state/frames/bridge.ts";
import { layersOf, pageChanges, pathTo } from "../state/frames/layers.ts";
import type { Target } from "../state/frames/selection.ts";

const SEEN = ["display", "width", "height", "color", "background-color", "font-size"];

export function PageOnly(props: { target: Target }) {
  const values = createAnswer(() => {
    pageChanges();

    return ask(props.target.frame, "computed", { ref: props.target, properties: SEEN });
  });
  const tag = () => pathTo(layersOf(props.target.frame), props.target).at(-1)?.tag ?? "element";

  return (
    <section class="px-3 py-3" data-page-only>
      <div class="font-mono font-medium">&lt;{tag()}&gt;</div>
      <p class="mt-1 text-muted">
        No line of this project's code renders this element (a library renders it, or the page is
        not part of the project), so it is read-only.
      </p>
      <dl class="mt-2 font-mono text-small">
        <For each={Object.entries(values() ?? {})}>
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
