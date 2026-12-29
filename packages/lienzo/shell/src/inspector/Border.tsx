import Width from "lucide-solid/icons/minus";
import Color from "lucide-solid/icons/pen-line";
import Plus from "lucide-solid/icons/plus";
import Trash from "lucide-solid/icons/trash";
import { Show } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { Pick } from "../parts/Pick.tsx";
import { tokens } from "../state/tokens.ts";
import { setStyle, setStyles, sharedRule } from "../state/writing.ts";
import { fitting } from "../tokens/fits.ts";
import { clearStyles } from "./clear.ts";
import type { Look } from "./look.ts";
import { Value } from "./Value.tsx";

const STYLES = ["solid", "dashed", "dotted", "double"];

const SIDES = ["", "-top", "-right", "-bottom", "-left"];
const PARTS = ["", "-width", "-style", "-color"];
const ALL = SIDES.flatMap((side) => PARTS.map((part) => `border${side}${part}`));

const PLAIN = "#d4d4d4";

// The project's own colour for lines, when it names one.
function lineColor(): string {
  const token = fitting(tokens(), "color").find(({ name }) => /border|line|outline/.test(name));

  return token ? `var(${token.name})` : PLAIN;
}

// A width alone draws nothing in a rule. Tailwind's reset makes every border
// solid.
const add = () =>
  setStyles({
    "border-width": "1px",
    ...(sharedRule() && { "border-style": "solid" }),
    "border-color": lineColor(),
  });

const remove = () => clearStyles(ALL, { "border-width": "0px" });

export function Border(props: { look: Look }) {
  const has = () =>
    props.look.isMixed("border-width") ||
    props.look.isMixed("border-style") ||
    (props.look("border-style") !== "none" && !/^(0px)?$/.test(props.look("border-width")));

  return (
    <Field
      label="Border"
      isEmpty={!has()}
      aside={
        <Show
          when={has()}
          fallback={<IconButton icon={Plus} label="Add border" onClick={() => void add()} />}
        >
          <IconButton icon={Trash} label="Remove the border" onClick={() => void remove()} />
        </Show>
      }
    >
      <div class="grid grid-cols-2 gap-1.5">
        <div class="col-span-2 flex">
          <Value of="border-color" look={props.look} sign={<Color size={13} />} />
        </div>
        <Value of="border-width" look={props.look} sign={<Width size={13} />} />
        <Pick
          name="style-border-style"
          choices={STYLES}
          value={props.look("border-style")}
          isMixed={props.look.isMixed("border-style")}
          set={(value) => void setStyle("border-style", value)}
        />
      </div>
    </Field>
  );
}
