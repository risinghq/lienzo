import type { JSX } from "solid-js";

export function Hint(props: { children: JSX.Element; class?: string }) {
  return <p class={`px-3 py-4 text-muted ${props.class ?? ""}`.trim()}>{props.children}</p>;
}
