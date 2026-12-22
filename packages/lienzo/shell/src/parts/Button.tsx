import { splitProps, type JSX } from "solid-js";

export function Button(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>) {
  const [own, rest] = splitProps(props, ["class"]);

  return <button type="button" {...rest} class={own.class ? `button ${own.class}` : "button"} />;
}
