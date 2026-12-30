import { omit } from "solid-js";
import { ValueField, type ValueFieldProps } from "./ValueField.tsx";

export function ValueRow(props: ValueFieldProps & { label: string }) {
  const field = omit(props, "label", "title");

  return (
    <div class="flex items-center gap-2 py-0.5" title={props.title ?? props.name}>
      <span class="w-24 shrink-0 truncate text-small text-muted">{props.label}</span>
      <ValueField {...field} />
    </div>
  );
}
