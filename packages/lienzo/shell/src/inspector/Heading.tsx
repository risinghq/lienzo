import ArrowDown from "lucide-solid/icons/arrow-down";
import ArrowUp from "lucide-solid/icons/arrow-up";
import Copy from "lucide-solid/icons/copy";
import Trash from "lucide-solid/icons/trash";
import { createResource, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { iconOf } from "../layers/kinds.ts";
import { IconButton } from "../parts/IconButton.tsx";
import { Place } from "../parts/Place.tsx";
import { keysOf } from "../state/actions.ts";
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
  const several = () => selection().length > 1;
  const move = (place: "earlier" | "later") =>
    void apply("element.move", { at: props.target.at, place });

  return (
    <section class="pt-2 pr-2 pl-3">
      <div class="flex h-7 items-center gap-1.5">
        <Dynamic
          component={iconOf(props.tag ?? "")}
          size={15}
          stroke-width={1.75}
          class="shrink-0 text-accent-ink"
        />
        <span class="min-w-0 flex-1 truncate font-mono font-medium">
          {props.tag ? `<${props.tag}>` : "…"}
        </span>

        <div class="flex">
          <Show when={!several()}>
            <IconButton
              icon={ArrowUp}
              label="Move up"
              keys={keysOf("earlier")}
              onClick={() => move("earlier")}
            />
            <IconButton
              icon={ArrowDown}
              label="Move down"
              keys={keysOf("later")}
              onClick={() => move("later")}
            />
          </Show>
          <IconButton
            icon={Copy}
            label="Duplicate"
            keys={keysOf("duplicate")}
            onClick={() => void duplicateSelected()}
          />
          <IconButton
            icon={Trash}
            label="Delete"
            keys={keysOf("remove")}
            onClick={() => void removeSelected()}
          />
        </div>
      </div>

      <div class="font-mono text-small break-all text-muted">
        <Place at={props.target.at} />
      </div>

      <Show when={repeats() > 1}>
        <p class="mt-1.5 text-small text-muted">
          This tag renders {repeats()} times here. A change reaches all of them.
        </p>
      </Show>

      <Show when={several()}>
        <p class="mt-1.5 text-small text-muted" data-selected-count>
          {selection().length} elements selected. A style change reaches all of them.
        </p>
      </Show>
    </section>
  );
}
