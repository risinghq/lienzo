import { Match, Show, Switch } from "solid-js";
import { Hint } from "../parts/Hint.tsx";
import { detail, unreadReason } from "../state/source/read.ts";
import { marquee } from "../state/gestures/frame-drag.ts";
import {
  area,
  gap,
  isGone,
  selected,
  selectedFrames,
  type Target,
} from "../state/frames/selection.ts";
import { inSession } from "../state/link/source.ts";
import { AreaNote } from "./AreaNote.tsx";
import { Details } from "./Details.tsx";
import { FrameCard } from "./FrameCard.tsx";
import { Heading } from "./Heading.tsx";
import { Leave } from "./Leave.tsx";
import { PageOnly } from "./PageOnly.tsx";
import { Wish } from "./Wish.tsx";

function Selected(props: { target: Target }) {
  return (
    <>
      <Show
        when={!unreadReason()}
        fallback={<Hint>Its code cannot be read now: {unreadReason()}.</Hint>}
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

const Gone = () => (
  <Hint>The selected element is no longer in its file. Select another one to edit it.</Hint>
);

function ElementCard() {
  return (
    <Show when={selected()} fallback={<Gone />}>
      {(target) => (
        <Show when={target().at !== ""} fallback={<PageOnly target={target()} />}>
          <Switch fallback={<Selected target={target()} />}>
            <Match when={gap()}>{(gap) => <Wish gap={gap()} />}</Match>
            <Match when={area()?.isAsked && area()}>{(area) => <AreaNote area={area()} />}</Match>
          </Switch>
        </Show>
      )}
    </Show>
  );
}

// What the selection is and what can change in it. Nothing selected, no card.
export function Inspector() {
  // A box being drawn selects frames as it grows.
  const hasFrames = () => selectedFrames().length > 0 && !marquee();

  return (
    <Show when={selected() || isGone() || hasFrames()}>
      <aside
        aria-label="Selection"
        class={[
          "card fixed right-3 z-20 w-72 max-w-[calc(100vw-1.5rem)] overflow-x-hidden overflow-y-auto",
          {
            "top-[calc(0.75rem+var(--ruler))] max-h-[calc(100%-1.5rem-var(--ruler))]": !inSession,
            // Below the controls the host of a session draws in that corner.
            "top-15 max-h-[calc(100%-4.5rem)]": inSession,
          },
        ]}
        data-inspector
      >
        <Show when={hasFrames()} fallback={<ElementCard />}>
          <FrameCard />
        </Show>
      </aside>
    </Show>
  );
}
