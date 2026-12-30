import { Icon as Drawn, type IconNode, type IconProps } from "@risinghq/ui/solid/icon";
import { omit } from "solid-js";

// The shapes of an icon, as lucide exports them.
export type { IconNode };

// An icon at the weight of the canvas's small text.
export function Icon(props: IconProps & { size: number }) {
  const rest = omit(props, "size");

  return <Drawn stroke-width={1.75} {...rest} width={props.size} height={props.size} />;
}
