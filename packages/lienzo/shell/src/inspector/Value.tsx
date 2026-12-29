import type { JSX } from "solid-js";
import { ValueField } from "../parts/ValueField.tsx";
import { setStyle } from "../state/writing.ts";
import { TokenPicker } from "../tokens/TokenPicker.tsx";
import type { Look } from "./look.ts";
import type { Edited } from "./properties.ts";

// One property of the element, to type over or to set from a token.
export function Value(props: { of: Edited; look: Look; sign?: JSX.Element; bare?: boolean }) {
  const set = (value: string) => void setStyle(props.of, value);

  return (
    <ValueField
      name={`style-${props.of}`}
      value={props.look(props.of)}
      title={`${props.of}, as the browser computes it in this frame`}
      sign={props.sign}
      bare={props.bare}
      set={set}
    >
      <TokenPicker property={props.of} value={props.look(props.of)} set={set} />
    </ValueField>
  );
}
