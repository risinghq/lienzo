import { splitProps, type JSX } from "solid-js";

type Look = { mono?: boolean };

function classOf(look: Look, extra?: string) {
  return ["field", look.mono ? "font-mono" : "", extra ?? ""].filter(Boolean).join(" ");
}

export function TextField(props: JSX.InputHTMLAttributes<HTMLInputElement> & Look) {
  const [own, rest] = splitProps(props, ["class", "mono"]);

  return <input autocomplete="off" spellcheck={false} {...rest} class={classOf(own, own.class)} />;
}

export function TextArea(props: JSX.TextareaHTMLAttributes<HTMLTextAreaElement> & Look) {
  const [own, rest] = splitProps(props, ["class", "mono"]);

  return <textarea {...rest} class={classOf(own, `resize-none ${own.class ?? ""}`.trim())} />;
}
