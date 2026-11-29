import { splitProps, type JSX } from "solid-js";

const base = "rounded border border-line px-2 py-1 hover:border-muted disabled:opacity-50";

export function Button(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>) {
  const [own, rest] = splitProps(props, ["class"]);

  return <button type="button" {...rest} class={own.class ? `${base} ${own.class}` : base} />;
}
