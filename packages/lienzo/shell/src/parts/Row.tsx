import type { JSX } from "@solidjs/web";

// A control with its name before it.
export function Row(props: { label: string; children: JSX.Element }) {
  return (
    <div class="flex items-center gap-2">
      <span class="w-16 shrink-0 text-small text-muted">{props.label}</span>
      <div class="flex min-w-0 flex-1">{props.children}</div>
    </div>
  );
}
