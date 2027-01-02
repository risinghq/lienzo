import type { JSX } from "@solidjs/web";
import { ValueField } from "../parts/ValueField.tsx";
import { setStyle, tryStyle } from "../state/source/writing.ts";
import { tokens } from "../state/source/tokens.ts";
import { fitting } from "../tokens/fits.ts";
import { offering, offeringAfter } from "../tokens/offer.ts";
import { TokenPicker } from "../tokens/TokenPicker.tsx";
import type { Look } from "./look.ts";
import { labelFor, type Edited } from "./properties.ts";

// One property of the selection, to type over, to step, or to set from a token.
export function Value(props: { of: Edited; look: Look; sign?: JSX.Element; bare?: boolean }) {
  const set = (value: string) => setStyle(props.of, value);

  return (
    <ValueField
      name={`style-${props.of}`}
      label={labelFor(props.of)}
      property={props.of}
      value={props.look(props.of)}
      placeholder={props.look.isMixed(props.of) ? "Mixed" : undefined}
      title={
        props.of === "color" || props.of === "background-color"
          ? props.of
          : `${props.of}, as the browser computes it in this frame`
      }
      sign={props.sign}
      bare={props.bare}
      set={(value) => offering(props.of, set)(value)}
      attempt={() => offeringAfter(props.of, tryStyle(props.of))}
      colorTokens={fitting(tokens(), "color")}
      background={props.of === "color" ? props.look.background() : undefined}
    >
      <TokenPicker
        property={props.of}
        value={props.look(props.of)}
        set={(value) => void set(value)}
      />
    </ValueField>
  );
}
