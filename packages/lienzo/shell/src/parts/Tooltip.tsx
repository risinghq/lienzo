import {
  createTooltipController,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@ui-sdk/solid/tooltip";
import type { ComponentProps } from "solid-js";
import { omit, Show } from "solid-js";
import styles from "./Tooltip.module.css";

export type Tip = {
  text: string;
  // The keys that do the same.
  keys?: string;
  // Whether the text is the button's own name, which is not to be read twice.
  isName?: boolean;
};

const tooltip = createTooltipController<Tip>();

// A button that says what it does when it is pointed at or gets the focus.
export function TipButton(
  props: Omit<ComponentProps<typeof TooltipTrigger>, "payload" | "controller"> & { tip: Tip },
) {
  const rest = omit(props, "tip");

  return <TooltipTrigger type="button" {...rest} controller={tooltip} payload={props.tip} />;
}

// The one tooltip that all of them share.
export function Tooltips() {
  return (
    <Tooltip controller={tooltip}>
      <TooltipContent<Tip> class={styles.tip}>
        {(state) => (
          <>
            <span aria-hidden={state.payload?.isName ? "true" : undefined}>
              {state.payload?.text}
            </span>
            <Show when={state.payload?.keys}>
              {(keys) => <kbd class={styles.keys}>{keys()}</kbd>}
            </Show>
          </>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
