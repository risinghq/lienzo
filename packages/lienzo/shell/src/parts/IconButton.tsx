import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";
import { Icon, type IconNode } from "./Icon.tsx";

type Props = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "title" | "children" | "class"> & {
  icon: IconNode;
  label: string;
  class?: string;
  // The keys that do the same.
  keys?: string;
  // More than the label says.
  title?: string;
};

export function IconButton(props: Props) {
  const rest = omit(props, "icon", "label", "keys", "title", "class");
  const title = () => props.title ?? (props.keys ? `${props.label} (${props.keys})` : props.label);

  return (
    <button
      type="button"
      {...rest}
      class={["icon-button", props.class]}
      aria-label={props.label}
      title={title()}
    >
      <Icon icon={props.icon} size={15} />
    </button>
  );
}
