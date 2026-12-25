import { Show, type JSX } from "solid-js";

export function Field(props: { label: string; aside?: JSX.Element; children: JSX.Element }) {
  return (
    <section class="border-b border-line px-3 pt-2.5 pb-3.5">
      <div class="mb-1.5 flex h-6 items-center justify-between">
        <h2 class="font-medium">{props.label}</h2>
        <Show when={props.aside}>{props.aside}</Show>
      </div>

      {props.children}
    </section>
  );
}
