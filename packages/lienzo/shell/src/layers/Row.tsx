import ChevronRight from "lucide-solid/icons/chevron-right";
import ComponentIcon from "lucide-solid/icons/component";
import Eye from "lucide-solid/icons/eye";
import EyeOff from "lucide-solid/icons/eye-off";
import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { fileOf } from "../../../src/source/location.ts";
import { ask } from "../state/bridge.ts";
import { isHidden, remember } from "../state/hidden.ts";
import { setNotice } from "../state/notice.ts";
import { hovered, isSame, selection, setHovered } from "../state/selection.ts";
import { dragOver, dropOn, endDrag, leaveRow, placeOver, startDrag, type Place } from "./drag.ts";
import { iconOf } from "./kinds.ts";
import type { RowData } from "./rows.ts";

export const ROW_HEIGHT = 28;

// Drawn in the row, so no row moves while an element is dragged over it.
const MARKS: Record<Place, string> = {
  before: "inset 0 2px var(--color-red-500)",
  after: "inset 0 -2px var(--color-red-500)",
  inside: "inset 0 0 0 2px var(--color-red-500)",
};

type RowProps = {
  row: RowData;
  id: string;
  // Its place in the whole list, from 0.
  index: number;
  isOpen: boolean;
  isActive: boolean;
  isSearching: boolean;
  onKeyDown(event: KeyboardEvent): void;
  onSelect(add: boolean): void;
  onMenu(event: MouseEvent): void;
  onToggle(): void;
};

export function Row(props: RowProps) {
  const { key, target, tag, text, depth, component, isParent } = props.row;

  const isSelected = () => selection().some((one) => isSame(one, target));
  const isOff = () => isHidden(target.frame, target.at);

  async function toggleHidden() {
    const { frame, at } = target;
    const hide = !isOff();

    try {
      await ask(frame, "hide", { at, hidden: hide });
      remember(frame, at, hide);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <div
      id={props.id}
      role="treeitem"
      aria-level={depth + 1}
      aria-posinset={props.row.position}
      aria-setsize={props.row.siblings}
      aria-label={[component, tag, text].filter(Boolean).join(" ")}
      aria-selected={isSelected()}
      aria-expanded={isParent ? props.isOpen : undefined}
      tabIndex={-1}
      data-at={target.at}
      title={target.at === "" ? undefined : fileOf(target.at)}
      class="group/row absolute inset-x-1 flex cursor-default items-center gap-1.5 rounded-md pr-1 text-small whitespace-nowrap select-none"
      classList={{
        "bg-accent/15": isSelected(),
        "bg-raised": !isSelected() && isSame(hovered(), target),
        "group-focus-visible/tree:outline-2 group-focus-visible/tree:-outline-offset-2 group-focus-visible/tree:outline-accent":
          props.isActive,
      }}
      style={{
        top: `${props.index * ROW_HEIGHT}px`,
        height: `${ROW_HEIGHT}px`,
        "padding-left": `${2 + depth * 12}px`,
        "box-shadow": MARKS[placeOver(key)!],
      }}
      draggable={target.at !== ""}
      onDragStart={(event) => {
        event.dataTransfer?.setData("text/plain", target.at);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "copyMove";
        void startDrag(props.row);
      }}
      onDragOver={(event) => dragOver(props.row, event)}
      onDragLeave={() => leaveRow(key)}
      onDrop={(event) => dropOn(props.row, event)}
      onDragEnd={endDrag}
      onKeyDown={props.onKeyDown}
      onClick={(event) => props.onSelect(event.shiftKey)}
      onContextMenu={(event) => props.onMenu(event)}
      onMouseEnter={() => setHovered(target)}
      onMouseLeave={() => setHovered(undefined)}
    >
      <button
        type="button"
        tabIndex={-1}
        class="-mr-1 grid h-full w-4 shrink-0 place-items-center text-muted hover:text-ink"
        classList={{ invisible: !isParent }}
        aria-label={props.isOpen ? "Collapse" : "Expand"}
        aria-disabled={props.isSearching || undefined}
        onClick={(event) => {
          event.stopPropagation();
          props.onToggle();
        }}
      >
        <ChevronRight size={12} class={props.isOpen ? "rotate-90" : undefined} aria-hidden="true" />
      </button>

      <Dynamic
        component={component ? ComponentIcon : iconOf(tag)}
        size={13}
        stroke-width={1.75}
        aria-hidden="true"
        class={`shrink-0 ${props.row.matches && (component || isSelected()) ? "text-accent-ink" : "text-muted"}`}
      />

      <span
        class="flex min-w-0 flex-1 items-baseline gap-1.5 overflow-hidden"
        classList={{ "opacity-50": isOff(), "text-muted": !props.row.matches }}
      >
        <Show when={component}>
          <span class="shrink-0 font-medium">{component}</span>
        </Show>
        <span class="shrink-0" classList={{ "text-muted": component !== undefined }}>
          {tag}
        </span>
        <span
          class="truncate"
          classList={{ "text-muted": !props.isSearching || !props.row.matches }}
        >
          {text}
        </span>
      </span>

      <Show when={target.at !== ""}>
        <button
          type="button"
          tabIndex={-1}
          class="grid h-full w-5 shrink-0 place-items-center text-muted hover:text-ink"
          classList={{
            "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100": !isOff(),
          }}
          aria-label={isOff() ? "Show" : "Hide"}
          aria-pressed={isOff()}
          title={isOff() ? "Show on the canvas" : "Hide on the canvas, without touching the code"}
          onClick={(event) => {
            event.stopPropagation();
            void toggleHidden();
          }}
        >
          <Dynamic component={isOff() ? EyeOff : Eye} size={13} stroke-width={1.75} />
        </button>
      </Show>
    </div>
  );
}
