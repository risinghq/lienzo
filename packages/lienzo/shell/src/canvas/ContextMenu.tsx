import { createEffect, For, Show } from "solid-js";
import { iconOf } from "../layers/kinds.ts";
import { Icon } from "../parts/Icon.tsx";
import { MenuItem, MenuList } from "../parts/Menu.tsx";
import { ACTIONS, isReady, keysOf, type ActionId } from "../state/actions.ts";
import { closeContextMenu, contextMenu, type Opened } from "../state/frames/contextMenu.ts";
import { setHovered, setSelected } from "../state/frames/selection.ts";

const GROUPS: Record<Opened["on"], ActionId[][]> = {
  element: [
    ["openLink"],
    ["copy", "cut", "paste", "pasteInside", "duplicate"],
    ["copyStyle", "pasteStyle"],
    ["parent", "earlier", "later", "wrap", "fitSelection"],
    ["draw"],
    ["remove"],
  ],
  canvas: [
    ["undo", "redo"],
    ["fit", "actualSize", "zoomIn", "zoomOut"],
    ["rulers", "guideDown", "guideAcross", "noGuides"],
    ["bare", "find"],
  ],
  frame: [
    ["page", "duplicate", "states"],
    ["undo", "redo"],
    ["saveFrame", "tidy", "fitSelection"],
    ["remove"],
  ],
};

const WIDTH = 288;

// The pointer lies on the menu's edge, not on a line of it, so the button that
// comes up there chooses nothing.
const EDGE = 2;

function placeAt({ x, y }: Opened) {
  const side = x + WIDTH > innerWidth ? "right" : "left";
  const left = Math.max(0, side === "right" ? x - WIDTH + EDGE : x - EDGE);

  return y < innerHeight / 2
    ? { left, top: y - EDGE, most: innerHeight - y - EDGE, from: `top ${side}` as const }
    : { left, bottom: innerHeight - y - EDGE, most: y - EDGE, from: `bottom ${side}` as const };
}

// What the right button opens: the actions of the canvas on what is selected,
// and the elements that lie over each other at the pointer.
export function ContextMenu() {
  let list!: HTMLDivElement;

  createEffect(contextMenu, (opened) => {
    if (opened) list.showPopover();
  });

  return (
    <MenuList
      ref={(node) => (list = node)}
      label={
        contextMenu()
          ? { canvas: "Canvas", element: "Element", frame: "Frame" }[contextMenu()!.on]
          : "Menu"
      }
      width={WIDTH}
      place={() => placeAt(contextMenu()!)}
      onClose={closeContextMenu}
    >
      {(close) => (
        <Show when={contextMenu()}>
          {(opened) => (
            <>
              <For each={GROUPS[opened().on]}>
                {(ids) => (
                  <div
                    role="group"
                    class="border-line not-first:mt-1 not-first:border-t not-first:pt-1"
                  >
                    <For each={ids}>
                      {(id) => (
                        <MenuItem
                          keys={keysOf(id)}
                          isOff={!isReady(ACTIONS[id])}
                          pick={() => {
                            close();
                            ACTIONS[id].run();
                          }}
                        >
                          {ACTIONS[id].label}
                        </MenuItem>
                      )}
                    </For>
                  </div>
                )}
              </For>

              <Show when={opened().under.length > 1}>
                <div
                  role="group"
                  aria-label="Under the pointer"
                  class="mt-1 border-t border-line pt-1"
                  onPointerLeave={() => setHovered(undefined)}
                >
                  <p class="px-2 py-1 text-muted" aria-hidden="true">
                    Under the pointer
                  </p>
                  <For each={opened().under}>
                    {({ target, tag, text }) => (
                      <MenuItem
                        point={() => setHovered(target)}
                        pick={() => {
                          close();
                          setHovered(undefined);
                          setSelected(target);
                        }}
                      >
                        <Icon
                          icon={iconOf(tag)}
                          size={13}
                          aria-hidden="true"
                          class="shrink-0 text-muted"
                        />
                        <span class="shrink-0">{tag}</span>
                        <span class="truncate text-muted">{text}</span>
                      </MenuItem>
                    )}
                  </For>
                </div>
              </Show>
            </>
          )}
        </Show>
      )}
    </MenuList>
  );
}
