import { splitProps } from "solid-js";
import { ValueField, type ValueFieldProps } from "./ValueField.tsx";

export function ValueRow(props: ValueFieldProps & { label: string }) {
  const [own, field] = splitProps(props, ["label", "title"]);

  return (
    <div class="flex items-center gap-2 py-0.5" title={own.title ?? field.name}>
      <span class="w-24 shrink-0 truncate text-small text-muted">{own.label}</span>
      <ValueField {...field} />
    </div>
  );
}
