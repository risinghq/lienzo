import { Component, MessageSquarePlus } from "lucide";
import { Show } from "solid-js";
import { carryFrom } from "../canvas/carrying.ts";
import { iconOf } from "../layers/kinds.ts";
import { Icon } from "../parts/Icon.tsx";
import { moving, putBy, type Item } from "../state/moving.ts";
import { setNotice } from "../state/notice.ts";
import { selected } from "../state/selection.ts";

type New = { item: Item } | { wish: true };

function place(cargo: New) {
  const target = selected();
  if (target && target.at !== "") void putBy(cargo, target);
  else setNotice("Select an element to put it after, or drag it onto a page.");
}

// Something new to drag onto a page. `off` says what it needs before it can be
// placed, in the place of its note.
export function Row(props: { cargo: New; note?: string; off?: string }) {
  const icon = () => {
    if (!("item" in props.cargo)) return MessageSquarePlus;

    return props.cargo.item.source ? Component : iconOf(props.cargo.item.tag);
  };
  const note = () => props.off ?? props.note;

  function press(event: PointerEvent) {
    if (event.button !== 0 || props.off) return;
    const row = event.currentTarget as HTMLElement;
    carryFrom(event, row, props.cargo, () => place(props.cargo));
  }

  return (
    <button
      type="button"
      class="-mx-1.5 flex w-[calc(100%+12px)] touch-none items-center gap-2.5 rounded-md px-1.5 py-1 text-left hover:bg-raised aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
      style={{ cursor: moving() ? (moving()?.landing ? "grabbing" : "no-drop") : undefined }}
      aria-disabled={props.off ? "true" : "false"}
      onPointerDown={press}
      // A pointer places the item when it comes up. A key has no pointer.
      onClick={(event) => event.detail === 0 && !props.off && place(props.cargo)}
    >
      <span class="grid size-7 shrink-0 place-items-center rounded-md border border-line text-muted">
        <Icon icon={icon()} size={15} />
      </span>

      <span class="min-w-0 flex-1">
        <Show
          when={"item" in props.cargo && props.cargo.item}
          fallback={<span class="block">Ask an agent</span>}
        >
          {(item) => <span class="block truncate font-mono text-small">{item().tag}</span>}
        </Show>
        <Show when={note()}>
          <span class="block truncate text-small text-muted" title={note()}>
            {note()}
          </span>
        </Show>
      </span>
    </button>
  );
}
