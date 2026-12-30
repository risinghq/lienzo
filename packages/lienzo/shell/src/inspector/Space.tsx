import type { JSX } from "@solidjs/web";
import type { Look } from "./look.ts";
import { Value } from "./Value.tsx";

type Side = "top" | "right" | "bottom" | "left";

// The four sides of one space, around what it surrounds.
function Ring(props: {
  of: "margin" | "padding";
  label: string;
  look: Look;
  class: string;
  children: JSX.Element;
}) {
  const side = (name: Side) => <Value bare of={`${props.of}-${name}`} look={props.look} />;

  return (
    <div class={`relative grid grid-cols-[2.75rem_1fr_2.75rem] items-center ${props.class}`}>
      <span class="absolute top-1.5 left-2 text-tag text-muted">{props.label}</span>

      <div class="col-span-3 mx-auto flex w-12">{side("top")}</div>
      {side("left")}
      {props.children}
      {side("right")}
      <div class="col-span-3 mx-auto flex w-12">{side("bottom")}</div>
    </div>
  );
}

// The margin and the padding as the box they make: a value sits on its side.
export function Space(props: { look: Look }) {
  return (
    <Ring of="margin" label="Margin" look={props.look} class="rounded-lg border border-line">
      <Ring of="padding" label="Padding" look={props.look} class="rounded-md bg-raised">
        <div class="h-5 rounded border border-line bg-panel" />
      </Ring>
    </Ring>
  );
}
