import { For, Show } from "solid-js";
import type { PageVariation } from "../../../src/bridge/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { openedFrom, type Frame } from "../state/frames.ts";
import {
  closeVersions,
  compare,
  drawsShown,
  isKept,
  keep,
  pick,
  variationsOf,
} from "../state/variations.ts";

// The versions of one element, to go through them in the frame itself.
function Choices(props: { frame: Frame; variation: PageVariation; named: boolean }) {
  return (
    <div
      role="group"
      aria-label={`Versions of ${props.variation.name}`}
      class="flex max-w-full flex-wrap items-center gap-1"
    >
      <Show when={props.named}>
        <span class="text-muted">{props.variation.name}</span>
      </Show>

      <For each={props.variation.versions}>
        {({ name }) => (
          <Button
            class="max-w-full truncate aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
            title={name}
            aria-pressed={props.variation.shown === name}
            onClick={() => pick(props.frame, { variation: props.variation.name, version: name })}
          >
            {name}
          </Button>
        )}
      </For>

      <Button
        class="border-transparent bg-transparent"
        title={`Open the ${props.variation.versions.length} versions of ${props.variation.name} side by side`}
        onClick={() => compare(props.frame, props.variation)}
      >
        Compare
      </Button>
    </div>
  );
}

// Above a frame: which version it shows, and what to do about the versions its
// page holds.
export function Versions(props: { frame: Frame }) {
  const comparing = () => openedFrom(props.frame.id).length > 0;
  const isOneOf = () => comparing() || props.frame.of !== undefined;
  const choices = () =>
    isOneOf() ? [] : variationsOf(props.frame.id).filter(({ versions }) => versions.length > 1);
  const shown = () => (props.frame.of || drawsShown(props.frame) ? props.frame.shows : undefined);

  const canKeep = () => {
    const shows = shown();
    return isOneOf() || (shows !== undefined && !isKept(shows));
  };

  return (
    <div class="flex flex-wrap-reverse items-center gap-2 empty:hidden">
      <Show when={isOneOf() && shown()}>
        {(shows) => <span class="font-semibold text-ink">{shows().version}</span>}
      </Show>

      <For each={choices()}>
        {(variation) => (
          <Choices frame={props.frame} variation={variation} named={choices().length > 1} />
        )}
      </For>

      <Show when={canKeep()}>
        <Button main onClick={() => void keep(props.frame)}>
          Keep
        </Button>
      </Show>

      <Show when={comparing()}>
        <Button onClick={() => closeVersions(props.frame.id)}>Close versions</Button>
      </Show>
    </div>
  );
}
