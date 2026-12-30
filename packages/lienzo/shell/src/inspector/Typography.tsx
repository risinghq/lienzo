import {
  ALargeSmall as SizeIcon,
  Baseline,
  CaseLower as Lower,
  CaseSensitive as Capital,
  CaseUpper as Upper,
  Italic,
  LetterB as Bold,
  LetterSpacing,
  Strikethrough as Strike,
  TextAlignCenter as Center,
  TextAlignEnd as End,
  TextAlignJustify as Justify,
  TextAlignStart as Start,
  Type as Family,
  Underline,
  ArrowsFromAxisDashedHorizontal as LineHeight,
} from "lucide";
import { Icon } from "../parts/Icon.tsx";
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
        <Value of="font-family" look={props.look} sign={<Icon icon={Family} size={13} />} />
      </div>
      <Value of="font-size" look={props.look} sign={<Icon icon={SizeIcon} size={14} />} />
      <Value of="font-weight" look={props.look} sign={<Icon icon={Bold} size={13} />} />
      <Value of="line-height" look={props.look} sign={<Icon icon={LineHeight} size={13} />} />
      <Value of="letter-spacing" look={props.look} sign={<Icon icon={LetterSpacing} size={13} />} />
      <Value of="color" look={props.look} sign={<Icon icon={Baseline} size={13} />} />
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
