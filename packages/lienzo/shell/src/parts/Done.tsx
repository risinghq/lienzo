import { SuccessCheck } from "@risinghq/ui/solid/feedback";
import type { JSX } from "@solidjs/web";

// Says that what a person asked for is done, with a check that draws itself.
export function Done(props: { children: JSX.Element }) {
  return (
    <p class="flex items-start gap-2 border-b border-line px-3 py-2.5">
      <SuccessCheck class="mt-px size-4 shrink-0" />
      <span class="min-w-0 wrap-break-word">{props.children}</span>
    </p>
  );
}
