import { Swap, SwapItem } from "@risinghq/ui/solid/feedback";
import { Check } from "lucide";
import { createSignal, onCleanup } from "solid-js";
import { Icon } from "./Icon.tsx";

const SAYS_SO_MS = 2_000;

// Copies a text and says so for a moment, at the width it always has.
export function Copy(props: { text: string; label: string; class: string; failed: () => void }) {
  const [hasCopied, setHasCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));

  function copied() {
    setHasCopied(true);
    clearTimeout(timer);
    timer = setTimeout(() => setHasCopied(false), SAYS_SO_MS);
  }

  return (
    <button
      type="button"
      class={props.class}
      onClick={() => void navigator.clipboard.writeText(props.text).then(copied, props.failed)}
    >
      <Swap value={hasCopied() ? "copied" : "rest"}>
        <SwapItem value="rest">{props.label}</SwapItem>
        <SwapItem value="copied">
          <span class="inline-flex items-center gap-1">
            <Icon icon={Check} size={13} aria-hidden="true" />
            Copied
          </span>
        </SwapItem>
      </Swap>
    </button>
  );
}
