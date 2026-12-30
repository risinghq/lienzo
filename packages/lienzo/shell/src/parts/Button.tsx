import { omit } from "solid-js";
import type { JSX } from "@solidjs/web";

type Props = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  // The one thing a panel is for.
  main?: boolean;
};

export function Button(props: Props) {
  const rest = omit(props, "class", "main");

  return (
    <button
      type="button"
      {...rest}
      class={["button", { "button-main": props.main }, props.class]}
    />
  );
}
