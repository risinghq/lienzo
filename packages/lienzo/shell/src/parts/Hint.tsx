import type { JSX } from "@solidjs/web";

export function Hint(props: { children: JSX.Element; class?: string }) {
  return <p class={`px-3 py-4 text-muted ${props.class ?? ""}`.trim()}>{props.children}</p>;
}
