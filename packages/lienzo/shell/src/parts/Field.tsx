import { Show } from "solid-js";
import type { JSX } from "@solidjs/web";

// A group of the inspector under its heading.
export function Field(props: {
  label: string;
  aside?: JSX.Element;
  // Only its heading, with what adds the first value beside it.
  isEmpty?: boolean;
  children: JSX.Element;
}) {
  return (
    <section
      class={[
        "border-b border-line px-3",
        { "py-1.5": props.isEmpty, "pt-2.5 pb-3.5": !props.isEmpty },
      ]}
    >
      <div
        class={[
          "flex h-6 items-center justify-between",
          { "text-muted": props.isEmpty, "mb-1.5": !props.isEmpty },
        ]}
      >
        <h2 class="font-medium">{props.label}</h2>
        {props.aside}
      </div>

      <Show when={!props.isEmpty}>{props.children}</Show>
    </section>
  );
}
