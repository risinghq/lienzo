import { Swap, SwapItem } from "@risinghq/ui/solid/feedback";
import { Spinner } from "@risinghq/ui/solid/elements";
import { omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";

type Props = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  // The one thing a panel is for.
  main?: boolean;
  // What the button is at while it works, such as "Saving", or else false. The
  // button keeps its width and its focus, and a press does nothing.
  busy?: string | false;
  onClick?: (event: MouseEvent & { currentTarget: HTMLButtonElement }) => void;
};

export function Button(props: Props) {
  const rest = omit(props, "class", "main", "busy", "onClick", "children");

  // The press of a submit button is what submits its form, by Enter too.
  function press(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
    if (props.busy) event.preventDefault();
    else props.onClick?.(event);
  }

  return (
    <button
      type="button"
      {...rest}
      aria-busy={props.busy ? "true" : undefined}
      class={["button", { "button-main": props.main }, props.class]}
      onClick={press}
    >
      <Show when={props.busy !== undefined} fallback={props.children}>
        <Swap value={props.busy ? "busy" : "rest"}>
          <SwapItem value="rest">{props.children}</SwapItem>
          <SwapItem value="busy">
            <Spinner aria-hidden="true" />
            <span class="sr-only">{props.busy}</span>
          </SwapItem>
        </Swap>
      </Show>
    </button>
  );
}
