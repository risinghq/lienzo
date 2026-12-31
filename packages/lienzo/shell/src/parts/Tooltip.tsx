import { restPopup } from "@risinghq/ui/popup";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, createUniqueId, omit, Show } from "solid-js";
import styles from "./Tooltip.module.css";

export type Tip = {
  text: string;
  // The keys that do the same.
  keys?: string;
  // Whether the text is the button's own name, which is not to be read twice.
  isName?: boolean;
};

type Props = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "ref" | "style"> & {
  ref?: (button: HTMLButtonElement) => void;
  tip: Tip;
};

const REST = { delay: 600, closeDelay: 0 };

// A button that says what it does when it is pointed at or gets the focus.
export function TipButton(props: Props) {
  const rest = omit(props, "tip", "ref");
  const id = createUniqueId();
  const anchor = `--tip-${id}`;
  const [button, setButton] = createSignal<HTMLButtonElement>();
  const [tip, setTip] = createSignal<HTMLElement>();

  createEffect(
    () => ({ trigger: button(), popup: tip() }),
    ({ trigger, popup }) => (trigger && popup ? restPopup(trigger, popup, () => REST) : undefined),
  );

  return (
    <>
      <button
        type="button"
        {...rest}
        ref={[setButton, props.ref]}
        style={{ "anchor-name": anchor }}
        aria-describedby={props.tip.isName ? undefined : id}
      />

      <span
        ref={setTip}
        id={id}
        role="tooltip"
        popover="manual"
        class={styles.tip}
        style={{ "position-anchor": anchor }}
      >
        <span>{props.tip.text}</span>
        <Show when={props.tip.keys}>{(keys) => <kbd class={styles.keys}>{keys()}</kbd>}</Show>
      </span>
    </>
  );
}
