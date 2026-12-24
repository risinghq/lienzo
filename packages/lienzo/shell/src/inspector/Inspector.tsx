import { Show } from "solid-js";
import { Hint } from "../parts/Hint.tsx";
import { detail, isLost } from "../state/read.ts";
import { gap, isGone, selected, type Target } from "../state/selection.ts";
import { Details } from "./Details.tsx";
import { Heading } from "./Heading.tsx";
import { Leave } from "./Leave.tsx";
import { PageOnly } from "./PageOnly.tsx";
import { Wish } from "./Wish.tsx";

function Selected(props: { target: Target }) {
  return (
    <>
      <Show
        when={!isLost()}
        fallback={<Hint>The code around this element changed. Select it again to edit it.</Hint>}
      >
        <Heading target={props.target} tag={detail()?.data.tag} />
      </Show>
      {/* Outside the detail, which goes away while an edit moves the element: an
          agent can edit the file that someone writes a note on. */}
      <Leave />
      <Show when={detail()}>{(detail) => <Details target={props.target} detail={detail()} />}</Show>
    </>
  );
}

function Nothing() {
  return (
    <Hint>
      {isGone()
        ? "The selected element is no longer in its file. Select another one to edit it."
        : "Select an element in a frame to edit it."}
    </Hint>
  );
}

export function Inspector() {
  return (
    <aside class="z-20 w-72 shrink-0 overflow-y-auto border-l border-line bg-panel" data-inspector>
      <Show when={selected()} fallback={<Nothing />}>
        {(target) => (
          <Show when={target().at !== ""} fallback={<PageOnly target={target()} />}>
            <Show when={gap()} fallback={<Selected target={target()} />}>
              {(gap) => <Wish gap={gap()} />}
            </Show>
          </Show>
        )}
      </Show>
    </aside>
  );
}
