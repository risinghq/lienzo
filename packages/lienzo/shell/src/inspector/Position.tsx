import { Layers2 as Order } from "lucide";
import { Icon } from "../parts/Icon.tsx";
import { Show } from "solid-js";
import { Letter } from "../parts/Glyphs.tsx";
import { Pick } from "../parts/Pick.tsx";
import { Row } from "../parts/Row.tsx";
import { setStyle } from "../state/source/writing.ts";
import type { Look } from "./look.ts";
import { Value } from "./Value.tsx";

const POSITIONS = ["static", "relative", "absolute", "fixed", "sticky"];

// Where an element goes when it leaves the flow. A static one ignores its sides.
export function Position(props: { look: Look }) {
  return (
    <div class="grid gap-1.5">
      <Row label="Position">
        <Pick
          name="style-position"
          label="Position"
          choices={POSITIONS}
          value={props.look("position")}
          isMixed={props.look.isMixed("position")}
          set={(value) => void setStyle("position", value)}
        />
      </Row>

      <Show when={props.look("position") !== "static"}>
        <div class="grid grid-cols-2 gap-1.5">
          <Value of="top" look={props.look} sign={<Letter>T</Letter>} />
          <Value of="right" look={props.look} sign={<Letter>R</Letter>} />
          <Value of="bottom" look={props.look} sign={<Letter>B</Letter>} />
          <Value of="left" look={props.look} sign={<Letter>L</Letter>} />
          <Value of="z-index" look={props.look} sign={<Icon icon={Order} size={13} />} />
        </div>
      </Show>
    </div>
  );
}
