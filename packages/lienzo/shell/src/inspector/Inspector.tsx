import { Show } from "solid-js";
import { Hint } from "../parts/Hint.tsx";
import { detail } from "../state/read.ts";
import { selected } from "../state/selection.ts";
import { Details } from "./Details.tsx";
import { PageOnly } from "./PageOnly.tsx";

export function Inspector() {
  return (
    <aside class="z-20 w-72 shrink-0 overflow-y-auto border-l border-line bg-panel" data-inspector>
      <Show when={selected()} fallback={<Hint>Select an element in a frame to edit it.</Hint>}>
        {(target) => (
          <Show when={target().at !== ""} fallback={<PageOnly target={target()} />}>
            <Show when={detail()}>
              {(detail) => <Details target={target()} detail={detail()} />}
            </Show>
          </Show>
        )}
      </Show>
    </aside>
  );
}
