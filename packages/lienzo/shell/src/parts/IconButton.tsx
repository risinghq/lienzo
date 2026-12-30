import { type ComponentProps, omit } from "solid-js";
import { Icon, type IconNode } from "./Icon.tsx";
import { TipButton } from "./Tooltip.tsx";

type Props = Omit<ComponentProps<typeof TipButton>, "tip" | "children" | "class"> & {
  icon: IconNode;
  label: string;
  class?: string;
  // The keys that do the same.
  keys?: string;
  // More than the label says.
  tip?: string;
};

export function IconButton(props: Props) {
  const rest = omit(props, "icon", "label", "keys", "tip", "class");

  return (
    <TipButton
      {...rest}
      class={["icon-button", props.class]}
      aria-label={props.label}
      tip={{ text: props.tip ?? props.label, keys: props.keys, isName: props.tip === undefined }}
    >
      <Icon icon={props.icon} size={15} />
    </TipButton>
  );
}
