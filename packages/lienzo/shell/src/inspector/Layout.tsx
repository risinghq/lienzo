import AlignCenterH from "lucide-solid/icons/align-center-horizontal";
import AlignCenterV from "lucide-solid/icons/align-center-vertical";
import AlignEndH from "lucide-solid/icons/align-end-horizontal";
import AlignEndV from "lucide-solid/icons/align-end-vertical";
import JustifyCenterH from "lucide-solid/icons/align-horizontal-justify-center";
import JustifyEndH from "lucide-solid/icons/align-horizontal-justify-end";
import JustifyStartH from "lucide-solid/icons/align-horizontal-justify-start";
import BetweenH from "lucide-solid/icons/align-horizontal-space-between";
import AlignStartH from "lucide-solid/icons/align-start-horizontal";
import AlignStartV from "lucide-solid/icons/align-start-vertical";
import JustifyCenterV from "lucide-solid/icons/align-vertical-justify-center";
import JustifyEndV from "lucide-solid/icons/align-vertical-justify-end";
import JustifyStartV from "lucide-solid/icons/align-vertical-justify-start";
import BetweenV from "lucide-solid/icons/align-vertical-space-between";
import ArrowDown from "lucide-solid/icons/arrow-down";
import ArrowRight from "lucide-solid/icons/arrow-right";
import Gap from "lucide-solid/icons/between-horizontal-start";
import StretchH from "lucide-solid/icons/stretch-horizontal";
import StretchV from "lucide-solid/icons/stretch-vertical";
import Wrap from "lucide-solid/icons/text-wrap";
import { Show } from "solid-js";
import { Choices, type Choice } from "../parts/Choices.tsx";
import { Pick } from "../parts/Pick.tsx";
import { Row } from "../parts/Row.tsx";
import { setStyle } from "../state/writing.ts";
import { setOrClear } from "./clear.ts";
import type { Look } from "./look.ts";
import type { Edited } from "./properties.ts";
import { Value } from "./Value.tsx";

const DISPLAYS = ["block", "flex", "grid", "inline", "inline-block", "inline-flex", "none"];

const DIRECTIONS: Choice[] = [
  { value: "row", label: "In a row", icon: ArrowRight },
  { value: "column", label: "In a column", icon: ArrowDown },
];

const WRAPS: Choice[] = [{ value: "wrap", label: "Wrap onto more lines", icon: Wrap }];

// Pictures of a row, then the same turned for a column.
const ALIGNS: [Choice[], Choice[]] = [
  [
    { value: "flex-start", label: "Align to the top", icon: AlignStartH },
    { value: "center", label: "Align to the middle", icon: AlignCenterH },
    { value: "flex-end", label: "Align to the bottom", icon: AlignEndH },
    { value: "stretch", label: "Stretch to the same height", icon: StretchV },
  ],
  [
    { value: "flex-start", label: "Align to the left", icon: AlignStartV },
    { value: "center", label: "Align to the center", icon: AlignCenterV },
    { value: "flex-end", label: "Align to the right", icon: AlignEndV },
    { value: "stretch", label: "Stretch to the same width", icon: StretchH },
  ],
];

const JUSTIFIES: [Choice[], Choice[]] = [
  [
    { value: "flex-start", label: "Pack to the left", icon: JustifyStartH },
    { value: "center", label: "Pack in the center", icon: JustifyCenterH },
    { value: "flex-end", label: "Pack to the right", icon: JustifyEndH },
    { value: "space-between", label: "Space between", icon: BetweenH },
  ],
  [
    { value: "flex-start", label: "Pack to the top", icon: JustifyStartV },
    { value: "center", label: "Pack in the middle", icon: JustifyCenterV },
    { value: "flex-end", label: "Pack to the bottom", icon: JustifyEndV },
    { value: "space-between", label: "Space between", icon: BetweenV },
  ],
];

// What a value that names no choice comes to in a flex box or a grid.
const MEANS: Record<string, string> = {
  start: "flex-start",
  end: "flex-end",
};

export const holdsBoxes = (look: Look) => /flex|grid/.test(look("display"));

export function Layout(props: { look: Look }) {
  const isFlex = () => props.look("display").includes("flex");
  const turned = () => (props.look("flex-direction").startsWith("column") && isFlex() ? 1 : 0);
  const isGrid = () => props.look("display").includes("grid");

  const chosen = (property: Edited, normal: string) => {
    const value = props.look(property);
    return value === "normal" ? normal : (MEANS[value] ?? value);
  };
  const set = (property: Edited) => (value: string) => void setStyle(property, value);

  return (
    <div class="grid gap-1.5">
      <Row label="Display">
        <Pick
          name="style-display"
          choices={DISPLAYS}
          value={props.look("display")}
          isMixed={props.look.isMixed("display")}
          set={set("display")}
        />
      </Row>

      <Show when={isGrid()}>
        <Row label="Columns">
          <Value of="grid-template-columns" look={props.look} />
        </Row>
        <Row label="Rows">
          <Value of="grid-template-rows" look={props.look} />
        </Row>
      </Show>

      <Show when={isFlex()}>
        <Row label="Direction">
          <Choices
            label="flex-direction"
            choices={DIRECTIONS}
            value={props.look("flex-direction")}
            set={set("flex-direction")}
          />
          <div class="ml-1.5 flex w-9">
            <Choices
              label="flex-wrap"
              choices={WRAPS}
              value={props.look("flex-wrap")}
              rest="nowrap"
              set={(value) => void setOrClear("flex-wrap", value, "nowrap")}
            />
          </div>
        </Row>
      </Show>

      <Show when={holdsBoxes(props.look)}>
        <Row label="Align">
          <Choices
            label="align-items"
            choices={ALIGNS[turned()]}
            value={chosen("align-items", "stretch")}
            set={set("align-items")}
          />
        </Row>
        <Row label="Justify">
          <Choices
            label="justify-content"
            choices={JUSTIFIES[turned()]}
            value={chosen("justify-content", "flex-start")}
            set={set("justify-content")}
          />
        </Row>
        <Row label="Gap">
          <Value of="gap" look={props.look} sign={<Gap size={13} />} />
        </Row>
      </Show>
    </div>
  );
}
