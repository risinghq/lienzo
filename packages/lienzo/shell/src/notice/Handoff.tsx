import { createSignal, Show } from "solid-js";
import { Copy } from "../parts/Copy.tsx";
import { addNote, noted } from "../state/features/notes.ts";
import { selected } from "../state/frames/selection.ts";

const button = "rounded-md bg-panel/15 px-2 py-1 font-medium hover:bg-panel/25";

// The elements the refused edit was to. It can name one that is not selected,
// as a drag in the layers does.
function refused(at: string | undefined) {
  const targets = noted();
  const frame = selected()?.frame;
  if (at === undefined || targets.some((target) => target.at === at)) return targets;

  return frame === undefined ? [] : [{ frame, at, index: 0 }];
}

export function Handoff(props: { text: string; at: string | undefined }) {
  const [isRefused, setIsRefused] = createSignal(false);
  const targets = refused(props.at);

  return (
    <>
      <div class="mt-2 flex gap-2">
        <Show when={targets.length > 0}>
          <button type="button" class={button} onClick={() => void addNote(targets, props.text)}>
            Leave for an agent
          </button>
        </Show>
        <Copy
          class={button}
          text={props.text}
          label="Copy for an agent"
          failed={() => setIsRefused(true)}
        />
      </div>
      <Show when={isRefused()}>
        <p class="mt-2">The browser did not let lienzo copy it. Select it here:</p>
        <pre data-handoff class="mt-2 whitespace-pre-wrap select-text">
          {props.text}
        </pre>
      </Show>
    </>
  );
}
