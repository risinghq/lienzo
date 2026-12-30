import { Plus } from "lucide";
import { Icon } from "../parts/Icon.tsx";
import { For, Show } from "solid-js";
import { Menu, MenuItem } from "../parts/Menu.tsx";
import type { Optional, OptionalStyles } from "./optional.ts";

// Offers the properties of a group that it does not show yet.
export function AddProperty(props: { group: string; all: Optional[]; optional: OptionalStyles }) {
  const left = () => props.all.filter(({ of }) => !props.optional.shows(of));

  return (
    <Show when={left().length > 0}>
      <Menu
        label={`Add to ${props.group}`}
        title="Add a property"
        sign={<Icon icon={Plus} size={15} stroke-width={1.75} />}
        class="icon-button"
      >
        {(close) => (
          <For each={left()}>
            {({ of, label }) => (
              <MenuItem
                pick={() => {
                  close();
                  props.optional.add(of);
                }}
              >
                <span class="flex-1">{label}</span>
                <span class="font-mono text-muted">{of}</span>
              </MenuItem>
            )}
          </For>
        )}
      </Menu>
    </Show>
  );
}
