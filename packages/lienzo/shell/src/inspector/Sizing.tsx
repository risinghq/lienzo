import ChevronsDownUp from "lucide-solid/icons/chevrons-down-up";
import ChevronsRightLeft from "lucide-solid/icons/chevrons-right-left";
import MoveHorizontal from "lucide-solid/icons/move-horizontal";
import MoveVertical from "lucide-solid/icons/move-vertical";
import Ruler from "lucide-solid/icons/ruler";
import { Show } from "solid-js";
import type { Sizing as Way } from "../../../src/bridge/protocol.ts";
import { Choices } from "../parts/Choices.tsx";
import { selection } from "../state/selection.ts";
import { sizingOf, type Size } from "../state/sizing.ts";
import { setSizing } from "../state/writing.ts";

const CHOICES = {
  width: [
    { value: "fixed", label: "Fixed width", icon: Ruler },
    { value: "hug", label: "Hug contents", icon: ChevronsRightLeft },
    { value: "fill", label: "Fill container", icon: MoveHorizontal },
  ],
  height: [
    { value: "fixed", label: "Fixed height", icon: Ruler },
    { value: "hug", label: "Hug contents", icon: ChevronsDownUp },
    { value: "fill", label: "Fill container", icon: MoveVertical },
  ],
};

// What decides the width or the height. None is chosen while the selected
// elements do not agree, or the source says something else, as `50%`.
export function Sizing(props: { of: Size }) {
  const sizings = () => selection().map(({ at }) => sizingOf(at, props.of));
  const now = () => {
    const [first, ...others] = new Set(sizings().map((sizing) => sizing?.now));

    return others.length === 0 ? (first ?? "") : "";
  };

  return (
    <Show when={sizings().every((sizing) => sizing !== undefined)}>
      <Choices
        label={props.of === "width" ? "Width from" : "Height from"}
        choices={CHOICES[props.of]}
        value={now()}
        set={(way) => way !== now() && void setSizing(props.of, way as Way)}
      />
    </Show>
  );
}
