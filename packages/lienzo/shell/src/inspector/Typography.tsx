import SizeIcon from "lucide-solid/icons/a-large-small";
import Baseline from "lucide-solid/icons/baseline";
import Lower from "lucide-solid/icons/case-lower";
import Capital from "lucide-solid/icons/case-sensitive";
import Upper from "lucide-solid/icons/case-upper";
import Italic from "lucide-solid/icons/italic";
import Bold from "lucide-solid/icons/letter-b";
import LetterSpacing from "lucide-solid/icons/letter-spacing";
import Strike from "lucide-solid/icons/strikethrough";
import Center from "lucide-solid/icons/text-align-center";
import End from "lucide-solid/icons/text-align-end";
import Justify from "lucide-solid/icons/text-align-justify";
import Start from "lucide-solid/icons/text-align-start";
import Family from "lucide-solid/icons/type";
import Underline from "lucide-solid/icons/underline";
import LineHeight from "lucide-solid/icons/arrows-from-axis-dashed-horizontal";
import { Choices, type Choice } from "../parts/Choices.tsx";
import { setStyle } from "../state/writing.ts";
import { setOrClear } from "./clear.ts";
import type { Look } from "./look.ts";
import { Value } from "./Value.tsx";

const ALIGNS: Choice[] = [
  { value: "left", label: "Align left", icon: Start },
  { value: "center", label: "Center", icon: Center },
  { value: "right", label: "Align right", icon: End },
  { value: "justify", label: "Justify", icon: Justify },
];

const SLANTS: Choice[] = [{ value: "italic", label: "Italic", icon: Italic }];

const LINES: Choice[] = [
  { value: "underline", label: "Underline", icon: Underline },
  { value: "line-through", label: "Strike through", icon: Strike },
];

const CASES: Choice[] = [
  { value: "uppercase", label: "Upper case", icon: Upper },
  { value: "lowercase", label: "Lower case", icon: Lower },
  { value: "capitalize", label: "Capitalize each word", icon: Capital },
];

const MEANS: Record<string, string> = { start: "left", end: "right" };

export function Typography(props: { look: Look }) {
  const align = () => MEANS[props.look("text-align")] ?? props.look("text-align");

  return (
    <div class="grid grid-cols-2 gap-1.5">
      <div class="col-span-2 flex">
        <Value of="font-family" look={props.look} sign={<Family size={13} />} />
      </div>
      <Value of="font-size" look={props.look} sign={<SizeIcon size={14} />} />
      <Value of="font-weight" look={props.look} sign={<Bold size={13} />} />
      <Value of="line-height" look={props.look} sign={<LineHeight size={13} />} />
      <Value of="letter-spacing" look={props.look} sign={<LetterSpacing size={13} />} />
      <Value of="color" look={props.look} sign={<Baseline size={13} />} />
      <Choices
        label="text-align"
        choices={ALIGNS}
        value={align()}
        set={(value) => void setStyle("text-align", value)}
      />
      <div class="flex gap-1.5">
        <Choices
          label="font-style"
          choices={SLANTS}
          value={props.look("font-style")}
          rest="normal"
          set={(value) => void setOrClear("font-style", value, "normal")}
        />
        <div class="flex flex-2">
          <Choices
            label="text-decoration-line"
            choices={LINES}
            value={props.look("text-decoration-line")}
            rest="none"
            set={(value) => void setOrClear("text-decoration-line", value, "none")}
          />
        </div>
      </div>
      <Choices
        label="text-transform"
        choices={CASES}
        value={props.look("text-transform")}
        rest="none"
        set={(value) => void setOrClear("text-transform", value, "none")}
      />
    </div>
  );
}
