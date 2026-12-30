import { omit } from "solid-js";
import { ValueField, type ValueFieldProps } from "./ValueField.tsx";

// What fits beside each other in the narrowest panel, in characters.
const LABEL = 14;
const VALUE = 18;

// A value with its label before it, or over it when one of them is long.
export function ValueRow(props: ValueFieldProps & { label: string }) {
  const field = omit(props, "label", "title");
  const isLong = () =>
    props.label.length > LABEL || (props.value || (props.placeholder ?? "")).length > VALUE;

  return (
    <div
      class={{ "grid gap-1 py-1": isLong(), "flex items-center gap-2 py-0.5": !isLong() }}
      title={props.title ?? props.name}
    >
      <span class={["truncate text-small text-muted", { "w-24 shrink-0": !isLong() }]}>
        {props.label}
      </span>
      <ValueField {...field} />
    </div>
  );
}
