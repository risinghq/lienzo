import ChevronRight from "lucide-solid/icons/chevron-right";
import ComponentIcon from "lucide-solid/icons/component";
import Eye from "lucide-solid/icons/eye";
import EyeOff from "lucide-solid/icons/eye-off";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { PlacesData } from "../../../src/protocol.ts";
import { parseLocation } from "../../../src/source/location.ts";
import { Hint } from "../parts/Hint.tsx";
import { ask } from "../state/bridge.ts";
import { frames } from "../state/frames.ts";
import { isHidden, remember } from "../state/hidden.ts";
import { keyOf, layerFrame, layersOf, pathTo, sameTarget, type Layer } from "../state/layers.ts";
import { moveTo, placesFor } from "../state/moving.ts";
import { setNotice } from "../state/notice.ts";
import { hovered, select, selected, selection, setHovered } from "../state/selection.ts";
import { iconOf } from "./kinds.ts";

const fileOf = (at: string) => (at === "" ? "" : parseLocation(at).file);

// What people call the component a file holds: `Card` for `src/Card.tsx`, and
// the folder's name for an `index`.
function componentOf(file: string): string {
  const [name = "", folder = ""] = file.split("/").toReversed();
  const stem = name.replace(/\.\w+$/, "");

  return stem === "index" && folder ? folder : stem;
}

type Place = "before" | "after" | "inside";

// Drawn in the row, so no row moves while an element is dragged over it.
const MARKS: Record<Place, string> = {
  before: "inset 0 2px var(--color-red-500)",
  after: "inset 0 -2px var(--color-red-500)",
  inside: "inset 0 0 0 2px var(--color-red-500)",
};

const [dragged, setDragged] = createSignal<string>();
const [places, setPlaces] = createSignal<PlacesData>();
const [over, setOver] = createSignal<{ key: string; place: Place }>();

async function startDrag(at: string) {
  setDragged(at);
  const found = await placesFor(at);
  if (dragged() === at) setPlaces(found);
}

function endDrag() {
  setDragged(undefined);
  setPlaces(undefined);
  setOver(undefined);
}

// The top and the bottom of a row are beside its element, the middle is in it.
// Where the code takes only one of the two, the whole row means that one.
function placeIn(row: HTMLElement, at: string, { clientY }: DragEvent): Place | undefined {
  const beside = places()?.beside.includes(at);
  const inside = places()?.inside.includes(at);
  const { top, height } = row.getBoundingClientRect();
  const part = (clientY - top) / height;

  if (inside && (!beside || (part >= 0.3 && part <= 0.7))) return "inside";
  if (!beside) return undefined;

  return part < 0.5 ? "before" : "after";
}

type Folding = { isOpen(key: string): boolean; toggle(key: string): void };

type RowProps = {
  layer: Layer;
  depth: number;
  // The files of the rows above, whose components are named already.
  above: string[];
  folding: Folding;
};

function Row(props: RowProps) {
  let row!: HTMLDivElement;

  const file = () => fileOf(props.layer.target.at);
  const component = () =>
    file() === "" || props.above.includes(file()) ? undefined : componentOf(file());

  const key = () => keyOf(props.layer.target);
  const open = () => props.folding.isOpen(key());
  const isSelected = () => selection().some((target) => sameTarget(target, props.layer.target));

  const off = () => isHidden(props.layer.target.frame, props.layer.target.at);

  async function toggle() {
    const { frame, at } = props.layer.target;
    const hide = !off();

    try {
      await ask(frame, "hide", { at, hidden: hide });
      remember(frame, at, hide);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }

  const place = () => {
    const now = over();
    return now?.key === key() ? now.place : undefined;
  };

  function dragOver(event: DragEvent) {
    const to = placeIn(row, props.layer.target.at, event);
    if (!to) return;
    event.preventDefault();
    setOver({ key: key(), place: to });
  }

  function dropHere(event: DragEvent) {
    const from = dragged();
    const { at } = props.layer.target;
    const to = placeIn(row, at, event);
    if (from === undefined || !to) return;
    event.preventDefault();
    void moveTo(from, { to: at, place: to });
  }

  createEffect(() => {
    if (sameTarget(selected(), props.layer.target)) row.scrollIntoView({ block: "nearest" });
  });

  return (
    <>
      <div
        ref={row}
        role="treeitem"
        aria-selected={isSelected()}
        aria-expanded={props.layer.children.length > 0 ? open() : undefined}
        title={props.layer.target.at}
        class="group/row mx-1 flex h-7 cursor-default items-center gap-1.5 rounded-md pr-1 text-small whitespace-nowrap select-none"
        classList={{
          "bg-accent/15": isSelected(),
          "bg-raised": !isSelected() && sameTarget(hovered(), props.layer.target),
        }}
        style={{
          "padding-left": `${2 + props.depth * 12}px`,
          "box-shadow": MARKS[place()!],
        }}
        draggable={props.layer.target.at !== ""}
        onDragStart={(event) => {
          event.dataTransfer?.setData("text/plain", props.layer.target.at);
          void startDrag(props.layer.target.at);
        }}
        onDragOver={dragOver}
        onDragLeave={() => place() && setOver(undefined)}
        onDrop={dropHere}
        onDragEnd={endDrag}
        onClick={(event) => select(props.layer.target, event.shiftKey)}
        onMouseEnter={() => setHovered(props.layer.target)}
        onMouseLeave={() => setHovered(undefined)}
      >
        <button
          type="button"
          class="-mr-1 grid h-full w-4 shrink-0 place-items-center text-muted hover:text-ink"
          classList={{ invisible: props.layer.children.length === 0 }}
          aria-label={open() ? "Collapse" : "Expand"}
          onClick={(event) => {
            event.stopPropagation();
            props.folding.toggle(key());
          }}
        >
          <ChevronRight size={12} class={open() ? "rotate-90" : undefined} aria-hidden="true" />
        </button>

        <Dynamic
          component={component() ? ComponentIcon : iconOf(props.layer.tag)}
          size={13}
          stroke-width={1.75}
          class={`shrink-0 ${component() || isSelected() ? "text-accent-ink" : "text-muted"}`}
        />

        <span
          class="flex min-w-0 flex-1 items-baseline gap-1.5 overflow-hidden"
          classList={{ "opacity-50": off() }}
        >
          <Show when={component()}>
            <span class="shrink-0 font-medium">{component()}</span>
          </Show>
          <span class="shrink-0" classList={{ "text-muted": component() !== undefined }}>
            {props.layer.tag}
          </span>
          <span class="truncate text-muted">{props.layer.text}</span>
        </span>

        <Show when={props.layer.target.at !== ""}>
          <button
            type="button"
            class="grid h-full w-5 shrink-0 place-items-center text-muted hover:text-ink"
            classList={{
              "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100": !off(),
            }}
            aria-label={off() ? "Show" : "Hide"}
            aria-pressed={off()}
            title={off() ? "Show on the canvas" : "Hide on the canvas, without touching the code"}
            onClick={(event) => {
              event.stopPropagation();
              void toggle();
            }}
          >
            <Dynamic component={off() ? EyeOff : Eye} size={13} stroke-width={1.75} />
          </button>
        </Show>
      </div>

      <Show when={open()}>
        <For each={props.layer.children}>
          {(child) => (
            <Row
              layer={child}
              depth={props.depth + 1}
              above={component() ? [...props.above, file()] : props.above}
              folding={props.folding}
            />
          )}
        </For>
      </Show>
    </>
  );
}

export function Layers() {
  const frame = () => frames.find((candidate) => candidate.id === layerFrame());
  const layers = createMemo(() => {
    const id = layerFrame();

    return id ? layersOf(id) : [];
  });

  const [closed, setClosed] = createSignal(new Set<string>());
  const folding: Folding = {
    isOpen: (key) => !closed().has(key),
    toggle: (key) =>
      setClosed((now) => {
        const next = new Set(now);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  };

  createEffect(() => {
    const target = selected();
    if (!target) return;

    const above = pathTo(layers(), target)
      .slice(0, -1)
      .map((layer) => keyOf(layer.target));
    setClosed((now) => {
      const next = new Set(now);
      for (const key of above) next.delete(key);
      return next;
    });
  });

  return (
    <div data-layers>
      <Show when={frame()}>
        {(shown) => (
          <p class="px-3 pb-2 text-small text-muted">
            <span class="font-mono">{shown().path}</span> at {shown().width} px
          </p>
        )}
      </Show>

      <Show
        when={layers().length > 0}
        fallback={<Hint class="py-2">This page has no marked elements.</Hint>}
      >
        <div role="tree" aria-label="Layers" aria-multiselectable="true" class="pb-3">
          <For each={layers()}>
            {(layer) => <Row layer={layer} depth={0} above={[]} folding={folding} />}
          </For>
        </div>
      </Show>
    </div>
  );
}
