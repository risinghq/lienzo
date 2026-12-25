import { splitProps, type JSX } from "solid-js";

type Props = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  // The one thing a panel is for.
  main?: boolean;
};

export function Button(props: Props) {
  const [own, rest] = splitProps(props, ["class", "main"]);
  const names = () => ["button", own.main && "button-main", own.class].filter(Boolean).join(" ");

  return <button type="button" {...rest} class={names()} />;
}
