import { Show } from "solid-js";

// The value as `#rrggbb`, which a colour input needs, when it is a hex colour
// with no alpha.
function hexOf(value: string): string | undefined {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;

  return /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
}

// One named value of a stylesheet: its label, a swatch when it is a hex
// colour, and a field. The field holds a draft while it has focus: `set` runs
// once, with the new value, when Enter is pressed, it loses focus, or the
// swatch closes. Escape drops the draft.
export function ValueRow(props: {
  name: string;
  label: string;
  value: string;
  title?: string;
  set: (value: string) => void;
}) {
  return (
    <div class="flex items-center gap-2 py-1" title={props.title ?? props.name}>
      <span class="min-w-0 flex-1 truncate font-mono" style={{ "font-size": "11px" }}>
        {props.label}
      </span>

      <Show when={hexOf(props.value)}>
        {(hex) => (
          <input
            type="color"
            aria-label={`Color de ${props.name}`}
            class="h-6 w-6 shrink-0 cursor-pointer rounded border border-line bg-raised"
            value={hex()}
            onChange={(event) => props.set(event.currentTarget.value)}
          />
        )}
      </Show>

      <input
        name={props.name}
        aria-label={`Valor de ${props.name}`}
        title={props.value}
        autocomplete="off"
        spellcheck={false}
        class="w-24 shrink-0 rounded border border-line bg-raised px-1.5 py-1 font-mono outline-none focus:border-accent"
        style={{ "font-size": "11px" }}
        value={props.value}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            event.currentTarget.value = props.value;
            event.currentTarget.blur();
          }
        }}
        onBlur={(event) => {
          const draft = event.currentTarget.value;
          if (draft !== props.value) props.set(draft);
        }}
      />
    </div>
  );
}
