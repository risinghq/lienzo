import { Show, type JSX } from "solid-js";
import { hexOf } from "./color.ts";
import { worked } from "./sum.ts";
import { TextField } from "./TextField.tsx";

export type ValueFieldProps = {
  name: string;
  value: string;
  title?: string;
  placeholder?: string;
  // The value is text, where `10-20` is not a sum.
  verbatim?: boolean;
  // Part of a picture that says what it is: only the value, centred.
  bare?: boolean;
  set: (value: string) => void;
  // What the value is of, drawn before it.
  sign?: JSX.Element;
  // Another way to set it, after it.
  children?: JSX.Element;
};

const BOXED = "bg-raised hover:border-line focus-within:hover:border-accent";
const BARE = "hover:bg-line focus-within:bg-panel [&>button]:w-3.5 [&>button]:bg-transparent";

// A value of the source to type over. Enter or leaving writes it, Escape
// brings the old one back.
export function ValueField(props: ValueFieldProps) {
  const inPicture = () =>
    props.value === "0px" ? "px-0 text-center text-muted" : "px-0 text-center";

  function leave(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    if (event.key === "Escape") event.currentTarget.value = props.value;

    event.currentTarget.blur();
  }

  function write(field: HTMLInputElement) {
    const value = props.verbatim ? field.value : worked(field.value, props.value);
    field.value = value;
    if (value !== props.value) props.set(value);
  }

  return (
    <div
      class={`group/value relative flex h-7 min-w-0 flex-1 items-center rounded-md border border-transparent focus-within:border-accent ${props.bare ? BARE : BOXED}`}
      title={props.title}
    >
      <Show when={props.sign}>
        <span class="grid w-6 shrink-0 place-items-center pl-1 text-muted">{props.sign}</span>
      </Show>

      <Show when={hexOf(props.value || (props.placeholder ?? ""))}>
        {(hex) => (
          <input
            type="color"
            aria-label={`Color of ${props.name}`}
            class="swatch ml-1.5"
            value={hex()}
            onChange={(event) => props.set(event.currentTarget.value)}
          />
        )}
      </Show>

      <TextField
        name={props.name}
        aria-label={`Value of ${props.name}`}
        title={props.value}
        placeholder={props.placeholder}
        class={`h-full min-w-0 flex-1 border-0 bg-transparent py-0 text-small tabular-nums ${props.bare ? inPicture() : "px-1.5"}`}
        value={props.value}
        onKeyDown={leave}
        onBlur={(event) => write(event.currentTarget)}
      />

      {props.children}
    </div>
  );
}
