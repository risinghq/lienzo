import { createSignal, Show } from "solid-js";

export function Handoff(props: { text: string }) {
  const [copied, setCopied] = createSignal<"yes" | "no">();
  const copy = () =>
    navigator.clipboard.writeText(props.text).then(
      () => setCopied("yes"),
      () => setCopied("no"),
    );

  return (
    <>
      <button
        type="button"
        class="mt-2 block rounded bg-ground/15 px-2 py-1 hover:bg-ground/25"
        onClick={() => void copy()}
      >
        {copied() === "yes" ? "Copied" : "Copy for an agent"}
      </button>
      <Show when={copied() === "no"}>
        <pre data-handoff class="mt-2 whitespace-pre-wrap select-text">
          {props.text}
        </pre>
      </Show>
    </>
  );
}
