import { createSignal, Show } from "solid-js";
import { addNote, noted } from "../state/notes.ts";
import { selected } from "../state/selection.ts";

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
  const [copied, setCopied] = createSignal<"yes" | "no">();
  const targets = refused(props.at);
  const copy = () =>
    navigator.clipboard.writeText(props.text).then(
      () => setCopied("yes"),
      () => setCopied("no"),
    );

  return (
    <>
      <div class="mt-2 flex gap-2">
        <Show when={targets.length > 0}>
          <button type="button" class={button} onClick={() => void addNote(targets, props.text)}>
            Leave for an agent
          </button>
        </Show>
        <button type="button" class={button} onClick={() => void copy()}>
          {copied() === "yes" ? "Copied" : "Copy for an agent"}
        </button>
      </div>
      <Show when={copied() === "no"}>
        <pre data-handoff class="mt-2 whitespace-pre-wrap select-text">
          {props.text}
        </pre>
      </Show>
    </>
  );
}
