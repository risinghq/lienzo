import { createMemo, For, Show } from "solid-js";
import { isPicked } from "../parts/colorPreview.ts";
import { Menu, MenuItem } from "../parts/Menu.tsx";
import { tokens } from "../state/source/tokens.ts";
import { fitting, standingFor } from "./fits.ts";
import { labelOf } from "../lib/token-names.ts";

function Diamond() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor">
      <path d="M6 1 11 6 6 11 1 6Z" />
    </svg>
  );
}

// Lists the tokens a property can take. It draws nothing when none fits. Its
// button lies over the end of a value field and shows when the field is pointed
// at, so that a row of fields stays quiet.
export function TokenPicker(props: {
  property: string;
  value: string;
  set: (value: string) => void;
}) {
  const fits = () => fitting(tokens(), props.property);

  function List(own: { close: () => void }) {
    const current = createMemo(() => standingFor(fits(), props.property, props.value));

    return (
      <For each={fits()}>
        {({ name, value }) => (
          <MenuItem
            checked={current().includes(name)}
            title={name}
            pick={() => {
              own.close();
              props.set(`var(${name})`);
            }}
          >
            <span class="min-w-0 flex-1 truncate">{labelOf(name)}</span>
            <span class="max-w-24 truncate text-muted">{value}</span>
          </MenuItem>
        )}
      </For>
    );
  }

  return (
    <Show when={fits().length > 0 && !isPicked(props.property, props.value, tokens())}>
      <Menu
        label={`Tokens for ${props.property}`}
        title="Use a token"
        sign={<Diamond />}
        class="absolute top-0 right-0 grid h-full w-6 place-items-center rounded-r-md bg-raised text-muted opacity-0 group-hover/value:opacity-100 hover:text-accent-ink focus-visible:opacity-100 aria-expanded:text-accent-ink aria-expanded:opacity-100"
        listClass="font-mono"
      >
        {(close) => <List close={close} />}
      </Menu>
    </Show>
  );
}
