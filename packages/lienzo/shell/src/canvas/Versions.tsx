import { For, Show } from "solid-js";
import { Button } from "../parts/Button.tsx";
import { openedFrom, type Frame } from "../state/frames.ts";
import { closeVersions, compare, drawsShown, keep, variationsOf } from "../state/variations.ts";
import { fit, view } from "../state/view.ts";

// Above a frame: which version it shows, and what to do about the versions its
// page holds. It keeps its size at every zoom, since the choice is made with
// all the versions in view, and takes no room, so no frame moves for it.
export function Versions(props: { frame: Frame }) {
  const comparing = () => openedFrom(props.frame.id).length > 0;
  const choices = () =>
    comparing() || props.frame.of
      ? []
      : variationsOf(props.frame.id).filter(({ versions }) => versions.length > 1);

  return (
    <div
      class="absolute bottom-full left-0 flex flex-wrap items-center gap-2 pb-1"
      style={{
        "font-size": "12px",
        width: `${props.frame.width * view().zoom}px`,
        transform: `scale(${1 / view().zoom})`,
        "transform-origin": "0 100%",
      }}
    >
      <Show when={props.frame.of || drawsShown(props.frame) ? props.frame.shows : undefined}>
        {(shows) => <span class="font-semibold text-ink">{shows().version}</span>}
      </Show>

      <Show when={comparing() || props.frame.of}>
        <Button onClick={() => void keep(props.frame)}>Keep</Button>
      </Show>

      <Show when={comparing()}>
        <Button onClick={() => closeVersions(props.frame.id)}>Close versions</Button>
      </Show>

      <For each={choices()}>
        {(variation) => (
          <Button
            class="max-w-full truncate"
            title={`Compare the versions of ${variation.name}`}
            onClick={() => {
              compare(props.frame, variation);
              queueMicrotask(fit);
            }}
          >
            Compare{" "}
            {choices().length > 1 ? variation.name : `${variation.versions.length} versions`}
          </Button>
        )}
      </For>
    </div>
  );
}
