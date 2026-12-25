import SizeIcon from "lucide-solid/icons/a-large-small";
import Baseline from "lucide-solid/icons/baseline";
import Bold from "lucide-solid/icons/letter-b";
import LetterSpacing from "lucide-solid/icons/letter-spacing";
import Center from "lucide-solid/icons/text-align-center";
import End from "lucide-solid/icons/text-align-end";
import Justify from "lucide-solid/icons/text-align-justify";
import Start from "lucide-solid/icons/text-align-start";
import LineHeight from "lucide-solid/icons/arrows-from-axis-dashed-horizontal";
import { Choices, type Choice } from "../parts/Choices.tsx";
import { setStyle } from "../state/writing.ts";
import type { Look } from "./look.ts";
import { Value } from "./Value.tsx";

const ALIGNS: Choice[] = [
  { value: "left", label: "Align left", icon: Start },
  { value: "center", label: "Center", icon: Center },
  { value: "right", label: "Align right", icon: End },
  { value: "justify", label: "Justify", icon: Justify },
];

const MEANS: Record<string, string> = { start: "left", end: "right" };

export function Typography(props: { look: Look }) {
  const align = () => MEANS[props.look("text-align")] ?? props.look("text-align");

  return (
    <div class="grid grid-cols-2 gap-1.5">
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
    </div>
  );
}
