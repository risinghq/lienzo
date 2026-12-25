import { splitProps, type JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { Icon } from "./Icon.ts";

type Props = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "title" | "children"> & {
  icon: Icon;
  label: string;
  // The keys that do the same.
  keys?: string;
  // More than the label says.
  title?: string;
};

export function IconButton(props: Props) {
  const [own, rest] = splitProps(props, ["icon", "label", "keys", "title", "class"]);
  const title = () => own.title ?? (own.keys ? `${own.label} (${own.keys})` : own.label);

  return (
    <button
      type="button"
      {...rest}
      class={own.class ? `icon-button ${own.class}` : "icon-button"}
      aria-label={own.label}
      title={title()}
    >
      <Dynamic component={own.icon} size={15} stroke-width={1.75} />
    </button>
  );
}
