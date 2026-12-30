import { onCleanup, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { ColorPicker } from "./ColorPicker.tsx";
import type { ColorToken } from "./colorValue.ts";
import { isPicked } from "./colorPreview.ts";
import { worked } from "./sum.ts";
import { TextField } from "./TextField.tsx";
import { stepped, typed, type Pace } from "./typed.ts";

type Written = Promise<{ ok: boolean } | undefined>;

// A value the page shows and the source does not have yet.
export type Trial = {
  show: (value: string) => void;
  keep: (value: string) => Written;
  drop: () => void;
};

export type ValueFieldProps = {
  name: string;
  // What it is called, when its name is not that.
  label?: string;
  value: string;
  title?: string;
  placeholder?: string;
  // The CSS property the value is of, when it is of one: what that takes is
  // checked, and an amount can be stepped.
  property?: string;
  // The value is text, where `10-20` is not a sum.
  verbatim?: boolean;
  // Part of a picture that says what it is: only the value, centred.
  bare?: boolean;
  set: (value: string) => void | Written;
  // Shows each step in the page before one is written.
  attempt?: () => Trial | undefined;
  colorTokens?: ColorToken[];
  background?: string;
  // What the value is of, drawn before it. An amount changes as it is dragged.
  sign?: JSX.Element;
  // Another way to set it, after it.
  children?: JSX.Element;
};

const BOXED = "bg-raised hover:border-line focus-within:hover:border-accent";
const BARE = "hover:bg-line focus-within:bg-panel [&>button]:w-3.5 [&>button]:bg-transparent";

const STEPS: Record<string, number> = { ArrowUp: 1, ArrowDown: -1 };

// A value of the source to type over. Enter or leaving writes it, Escape
// brings the old one back.
export function ValueField(props: ValueFieldProps) {
  let field!: HTMLInputElement;
  let trial: Trial | undefined;
  // The value being written, until `props.value` can hold it.
  let kept: string | undefined;
  // The value before the trial, which can change `props.value` as it shows.
  let untried: string | undefined;

  const label = () => props.label ?? props.name;
  const current = () => kept ?? untried ?? props.value;
  onCleanup(() => trial?.drop());

  const inPicture = () =>
    props.value === "0px" ? "px-0 text-center text-muted" : "px-0 text-center";

  const read = (draft: string) => {
    if (props.verbatim) return { value: draft };
    if (draft.trim() === "") return { value: "" };
    if (props.property === undefined) return { value: worked(draft, current()) };

    return typed(props.property, draft, current());
  };

  function restore() {
    field.value = current();
    field.setCustomValidity("");

    trial?.drop();
    trial = undefined;
    untried = undefined;
  }

  function attempt(value: string) {
    untried ??= props.value;
    trial ??= props.attempt?.();
    trial?.show(value);
  }

  async function write(value: string) {
    const held = trial;
    trial = undefined;
    untried = undefined;
    kept = value;

    const writing = held ? held.keep(value) : props.set(value);
    const result = await Promise.resolve(writing).catch(() => ({ ok: false }));
    // A later value waits for its own answer.
    if (kept !== value) return;
    kept = undefined;

    // Without its value a property still has one, that the page gives it.
    const isAnother = value === "" || (result !== undefined && !result.ok);
    if (isAnother && document.activeElement !== field) restore();
  }

  function leave() {
    const result = read(field.value);
    if ("refused" in result || result.value === current()) return restore();

    field.value = result.value;
    void write(result.value);
  }

  function step(steps: number, pace: Pace): boolean {
    const next = props.property && stepped(props.property, field.value, steps, pace);
    if (!next) return false;

    field.value = next;
    attempt(next);
    return true;
  }

  // A draft that is refused stays, with the reason, to be put right.
  function enter() {
    const result = read(field.value);
    if ("refused" in result) {
      field.setCustomValidity(result.refused);
      field.reportValidity();
      return;
    }

    field.blur();
  }

  function keyDown(event: KeyboardEvent) {
    if (event.key === "Enter") return enter();
    if (event.key === "Escape") {
      restore();
      return field.blur();
    }

    const steps = STEPS[event.key];
    if (steps !== undefined && step(steps, event)) event.preventDefault();
  }

  function drag(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (event.button !== 0) return;
    event.preventDefault();

    const handle = event.currentTarget;
    let from = event.clientX;
    let hasMoved = false;

    const move = (moved: PointerEvent) => {
      const steps = Math.round(moved.clientX - from);
      if (steps === 0) return;

      from += steps;
      hasMoved = step(steps, moved) || hasMoved;
    };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      if (hasMoved) leave();
      else field.select();
    };

    handle.setPointerCapture(event.pointerId);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", stop, { once: true });
  }

  const isAmount = () =>
    props.property !== undefined &&
    stepped(props.property, props.value, 0, { shiftKey: false, altKey: false }) !== undefined;

  return (
    <div
      class={`group/value relative flex h-7 min-w-0 flex-1 items-center rounded-md border border-transparent focus-within:border-accent has-invalid:focus-within:border-removed ${props.bare ? BARE : BOXED}`}
      title={props.title}
    >
      <Show when={props.sign}>
        <span
          class={[
            "grid h-full w-6 shrink-0 place-items-center pl-1 text-muted",
            { "cursor-ew-resize touch-none hover:text-ink": isAmount() },
          ]}
          onPointerDown={drag}
        >
          {props.sign}
        </span>
      </Show>

      <Show
        when={isPicked(
          props.property,
          props.value || (props.placeholder ?? ""),
          props.colorTokens ?? [],
        )}
      >
        <ColorPicker
          label={label()}
          value={props.value || props.placeholder || "transparent"}
          tokens={props.colorTokens ?? []}
          background={props.background}
          set={props.set}
          attempt={props.attempt}
        />
      </Show>

      <TextField
        ref={field}
        name={props.name}
        aria-label={label()}
        title={props.value}
        placeholder={props.placeholder}
        class={`h-full min-w-0 flex-1 border-0 bg-transparent py-0 text-small tabular-nums max-sm:text-base ${props.bare ? inPicture() : "px-1.5"}`}
        value={props.value}
        onInput={() => field.setCustomValidity("")}
        onKeyDown={keyDown}
        onBlur={leave}
      />

      {props.children}
    </div>
  );
}
