import { createEffect, omit } from "solid-js";
import type { JSX } from "@solidjs/web";

type Look = { mono?: boolean };

type Control = HTMLInputElement | HTMLTextAreaElement;

// Shows `value` in the field, except over text the user is typing there. What it
// returns takes the field.
function shows<T extends Control>(props: { value?: unknown }): (field: T) => void {
  let field!: T;
  let shown: string | undefined;

  createEffect(
    () => props.value,
    (value) => {
      if (value === undefined) return;

      const next = String(value);
      if (next === shown) return;

      const isTyped = document.activeElement === field && field.value !== (shown ?? "");
      shown = next;
      if (!isTyped) field.value = next;
    },
  );

  return (drawn) => (field = drawn);
}

export function TextField(props: JSX.InputHTMLAttributes<HTMLInputElement> & Look) {
  const rest = omit(props, "class", "mono", "value", "ref");
  const take = shows(props);

  return (
    <input
      autocomplete="off"
      spellcheck="false"
      {...rest}
      ref={[take, props.ref]}
      class={["field", { "font-mono": props.mono }, props.class]}
    />
  );
}

export function TextArea(props: JSX.TextareaHTMLAttributes<HTMLTextAreaElement> & Look) {
  const rest = omit(props, "class", "mono", "value", "ref");
  const take = shows(props);

  return (
    <textarea
      {...rest}
      ref={[take, props.ref]}
      class={["field resize-none", { "font-mono": props.mono }, props.class]}
    />
  );
}
