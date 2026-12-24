import { createResource, Show } from "solid-js";
import { Button } from "../parts/Button.tsx";
import { ask } from "../state/bridge.ts";
import { apply, duplicateSelected, removeSelected } from "../state/edits.ts";
import { pageChanges } from "../state/layers.ts";
import { selection, type Target } from "../state/selection.ts";

// `tag` is undefined until the source is read.
export function Heading(props: { target: Target; tag: string | undefined }) {
  const [count] = createResource(
    () => ({ target: props.target, page: pageChanges() }),
    ({ target }) => ask(target.frame, "count", { at: target.at }).catch(() => 0),
  );
  const repeats = () => count.latest ?? 0;
  const at = () => props.target.at;
  const several = () => selection().length > 1;

  return (
    <section class="border-b border-line px-3 py-3">
      <div class="font-mono" style={{ "font-size": "13px" }}>
        {props.tag ? `<${props.tag}>` : "…"}
      </div>

      <div class="mt-1 font-mono break-all text-muted" style={{ "font-size": "11px" }}>
        {props.target.at}
      </div>

      <Show when={repeats() > 1}>
        <p class="mt-2 text-muted">
          This tag renders {repeats()} times here. A change reaches all of them.
        </p>
      </Show>

      <Show when={several()}>
        <p class="mt-2 text-muted" data-selected-count>
          {selection().length} elements selected. A style change reaches all of them.
        </p>
      </Show>

      <div class="mt-2 flex flex-wrap gap-2">
        <Button title="Ctrl+D" onClick={() => void duplicateSelected()}>
          Duplicate
        </Button>
        <Button title="Del" onClick={() => void removeSelected()}>
          Delete
        </Button>
        <Show when={!several()}>
          <Button
            title="Alt+↑"
            onClick={() => void apply("element.move", { at: at(), place: "earlier" })}
          >
            Move up
          </Button>
          <Button
            title="Alt+↓"
            onClick={() => void apply("element.move", { at: at(), place: "later" })}
          >
            Move down
          </Button>
        </Show>
      </div>
    </section>
  );
}
