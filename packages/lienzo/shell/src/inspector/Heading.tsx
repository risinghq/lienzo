import { ArrowDown, ArrowUp, Copy, Trash } from "lucide";
import { Show } from "solid-js";
import { iconOf } from "../layers/kinds.ts";
import { Icon } from "../parts/Icon.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { Place } from "../parts/Place.tsx";
import { ACTIONS, keysOf } from "../state/actions.ts";
import { createAnswer } from "../state/lib/answer.ts";
import { ask } from "../state/frames/bridge.ts";
import { duplicateSelected, removeSelected } from "../state/source/edits.ts";
import { pageChanges } from "../state/frames/layers.ts";
import { linkedPage, openLink } from "../state/frames/open-page.ts";
import { selection, type Target } from "../state/frames/selection.ts";

// `tag` is undefined until the source is read.
export function Heading(props: { target: Target; tag: string | undefined }) {
  const count = createAnswer(() => {
    pageChanges();

    return ask(props.target.frame, "count", { at: props.target.at });
  });
  const repeats = () => count() ?? 0;
  const several = () => selection().length > 1;

  return (
    <section class="pt-2 pr-2 pl-3">
      <div class="flex h-7 items-center gap-1.5">
        <Icon icon={iconOf(props.tag ?? "")} size={15} class="shrink-0 text-accent-ink" />
        <span class="min-w-0 flex-1 truncate font-mono font-medium">
          {props.tag ? `<${props.tag}>` : "…"}
        </span>

        <div class="flex">
          <IconButton
            icon={ArrowUp}
            label="Move up"
            keys={keysOf("earlier")}
            onClick={() => void ACTIONS.earlier.run()}
          />
          <IconButton
            icon={ArrowDown}
            label="Move down"
            keys={keysOf("later")}
            onClick={() => void ACTIONS.later.run()}
          />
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

      <Show when={linkedPage()}>
        {(page) => (
          <div class="mt-2 pr-1">
            <button type="button" class="button w-full" onClick={openLink}>
              <span class="truncate">
                Open <span class="font-mono">{page()}</span>
              </span>
            </button>
          </div>
        )}
      </Show>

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
