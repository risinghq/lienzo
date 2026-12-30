import type { JSX } from "@solidjs/web";

// One letter for a value no picture says better.
export function Letter(props: { children: JSX.Element }) {
  return <span class="text-small text-muted">{props.children}</span>;
}
