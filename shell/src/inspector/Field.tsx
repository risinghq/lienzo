import type { JSX } from "solid-js";

// A titled section of the inspector.
export function Field(props: { label: string; children: JSX.Element }) {
  return (
    <section class="border-b border-line px-3 py-3">
      <h2 class="mb-2 text-muted" style={{ "font-size": "11px" }}>
        {props.label}
      </h2>

      {props.children}
    </section>
  );
}
