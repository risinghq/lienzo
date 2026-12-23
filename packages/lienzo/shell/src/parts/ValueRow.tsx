import { Show, type JSX } from "solid-js";
import { worked } from "./sum.ts";
import { TextField } from "./TextField.tsx";

function hexOf(value: string): string | undefined {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;

  return /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
}

export function ValueRow(props: {
  name: string;
  label: string;
  value: string;
  title?: string;
  placeholder?: string;
  // The value is text, where `10-20` is not a sum.
  verbatim?: boolean;
  set: (value: string) => void;
  children?: JSX.Element;
}) {
  return (
    <div class="flex items-center gap-2 py-1" title={props.title ?? props.name}>
      <span class="min-w-0 flex-1 truncate font-mono" style={{ "font-size": "11px" }}>
        {props.label}
      </span>

      {props.children}

      <Show when={hexOf(props.value || (props.placeholder ?? ""))}>
        {(hex) => (
          <input
            type="color"
            aria-label={`Color of ${props.name}`}
            class="h-6 w-6 shrink-0 cursor-pointer rounded border border-line bg-raised"
            value={hex()}
            onChange={(event) => props.set(event.currentTarget.value)}
          />
        )}
      </Show>

      <TextField
        mono
        name={props.name}
        aria-label={`Value of ${props.name}`}
        title={props.value}
        placeholder={props.placeholder}
        class="w-24 shrink-0 px-1.5 py-1"
        style={{ "font-size": "11px" }}
        value={props.value}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            event.currentTarget.value = props.value;
            event.currentTarget.blur();
          }
        }}
        onBlur={(event) => {
          const typed = event.currentTarget.value;
          const value = props.verbatim ? typed : worked(typed, props.value);
          event.currentTarget.value = value;
          if (value !== props.value) props.set(value);
        }}
      />
    </div>
  );
}
