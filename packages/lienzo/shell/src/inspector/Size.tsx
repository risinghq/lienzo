import { For, Show } from "solid-js";
import { Letter } from "../parts/Glyphs.tsx";
import { Pick } from "../parts/Pick.tsx";
import { Row } from "../parts/Row.tsx";
import { setStyle } from "../state/source/writing.ts";
import type { Look } from "./look.ts";
import type { Optional, OptionalStyles } from "./optional.ts";
import { Sizing } from "./Sizing.tsx";
import { Value } from "./Value.tsx";

const LIMITS: Optional[] = [
  { of: "min-width", label: "Min width" },
  { of: "max-width", label: "Max width" },
  { of: "min-height", label: "Min height" },
  { of: "max-height", label: "Max height" },
  { of: "aspect-ratio", label: "Ratio" },
];

export const sizeOptions: Optional[] = [...LIMITS, { of: "overflow", label: "Overflow" }];

const OVERFLOWS = ["visible", "hidden", "clip", "auto", "scroll"];

export function Size(props: { look: Look; optional: OptionalStyles }) {
  return (
    <div class="grid gap-1.5">
      <div class="grid grid-cols-2 gap-1.5">
        <Value of="width" look={props.look} sign={<Letter>W</Letter>} />
        <Value of="height" look={props.look} sign={<Letter>H</Letter>} />
        <Sizing of="width" />
        <Sizing of="height" />
      </div>

      <For each={LIMITS}>
        {({ of, label }) => (
          <Show when={props.optional.shows(of)}>
            <Row label={label}>
              <Value of={of} look={props.look} />
            </Row>
          </Show>
        )}
      </For>

      <Show when={props.optional.shows("overflow")}>
        <Row label="Overflow">
          <Pick
            name="style-overflow"
            label="Overflow"
            choices={OVERFLOWS}
            value={props.look("overflow")}
            isMixed={props.look.isMixed("overflow")}
            set={(value) => void setStyle("overflow", value)}
          />
        </Row>
      </Show>
    </div>
  );
}
