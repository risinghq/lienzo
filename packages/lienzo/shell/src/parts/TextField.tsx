import { createEffect, splitProps, type JSX } from "solid-js";

type Look = { mono?: boolean };

function classOf(look: Look, extra?: string) {
  return ["field", look.mono ? "font-mono" : "", extra ?? ""].filter(Boolean).join(" ");
}

type Control = HTMLInputElement | HTMLTextAreaElement;

// Shows `value` in the field, except over text the user is typing there.
function shows<T extends Control>(
  props: { value?: unknown; ref?: T | ((field: T) => void) },
  field: T,
) {
  (props.ref as ((field: T) => void) | undefined)?.(field);
  let shown: string | undefined;

  createEffect(() => {
    if (props.value === undefined) return;

    const next = String(props.value);
    if (next === shown) return;

    const typing = document.activeElement === field && field.value !== shown;
    shown = next;
    if (!typing) field.value = next;
  });
}

export function TextField(props: JSX.InputHTMLAttributes<HTMLInputElement> & Look) {
  const [own, rest] = splitProps(props, ["class", "mono", "value", "ref"]);

  return (
    <input
      autocomplete="off"
      spellcheck={false}
      {...rest}
      ref={(field) => shows(own, field)}
      class={classOf(own, own.class)}
    />
  );
}

export function TextArea(props: JSX.TextareaHTMLAttributes<HTMLTextAreaElement> & Look) {
  const [own, rest] = splitProps(props, ["class", "mono", "value", "ref"]);

  return (
    <textarea
      {...rest}
      ref={(field) => shows(own, field)}
      class={classOf(own, `resize-none ${own.class ?? ""}`.trim())}
    />
  );
}
