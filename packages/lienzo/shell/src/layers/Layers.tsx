import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { Hint } from "../parts/Hint.tsx";
import { ask } from "../state/bridge.ts";
import { frames } from "../state/frames.ts";
import { isHidden, remember } from "../state/hidden.ts";
import { keyOf, layerFrame, layersOf, pathTo, sameTarget, type Layer } from "../state/layers.ts";
import { setNotice } from "../state/notice.ts";
import { hovered, select, selected, selection, setHovered } from "../state/selection.ts";

function placeOf(at: string): string {
  if (at === "") return "";
  const parts = at.split(":");
  const file = parts.slice(0, -2).join(":");

  return `${file.split("/").pop()}:${parts.at(-2)}`;
}

type Folding = { isOpen(key: string): boolean; toggle(key: string): void };

function Row(props: { layer: Layer; depth: number; folding: Folding }) {
  let row!: HTMLDivElement;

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
        class="flex cursor-default items-center gap-1 py-0.5 pr-2 font-mono whitespace-nowrap select-none"
        classList={{
          "bg-accent text-on-accent": isSelected(),
          "bg-line": !isSelected() && sameTarget(hovered(), props.layer.target),
        }}
        style={{ "padding-left": `${8 + props.depth * 12}px`, "font-size": "12px" }}
        onClick={(event) => select(props.layer.target, event.shiftKey)}
        onMouseEnter={() => setHovered(props.layer.target)}
        onMouseLeave={() => setHovered(undefined)}
      >
        <button
          type="button"
          class="w-3 shrink-0 text-center"
          classList={{ invisible: props.layer.children.length === 0 }}
          aria-label={open() ? "Collapse" : "Expand"}
          onClick={(event) => {
            event.stopPropagation();
            props.folding.toggle(key());
          }}
        >
          {open() ? "▾" : "▸"}
        </button>

        <span classList={{ "opacity-60": props.layer.target.at === "" || off() }}>
          {props.layer.tag}
        </span>
        <span
          class="flex-1 truncate"
          classList={{ "text-muted": !isSelected(), "opacity-60": off() }}
        >
          {placeOf(props.layer.target.at)}
        </span>

        <Show when={props.layer.target.at !== ""}>
          <button
            type="button"
            class="w-4 shrink-0 text-center"
            classList={{ "opacity-40 hover:opacity-100": !off() }}
            aria-label={off() ? "Show" : "Hide"}
            aria-pressed={off()}
            title={off() ? "Show on the canvas" : "Hide on the canvas, without touching the code"}
            onClick={(event) => {
              event.stopPropagation();
              void toggle();
            }}
          >
            {off() ? "◌" : "●"}
          </button>
        </Show>
      </div>

      <Show when={open()}>
        <For each={props.layer.children}>
          {(child) => <Row layer={child} depth={props.depth + 1} folding={props.folding} />}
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
          <p class="px-3 py-2 text-muted" style={{ "font-size": "12px" }}>
            {shown().path} at {shown().width} px
          </p>
        )}
      </Show>

      <Show
        when={layers().length > 0}
        fallback={<Hint class="py-2">This page has no marked elements.</Hint>}
      >
        <div role="tree" aria-label="Layers" aria-multiselectable="true" class="pb-3">
          <For each={layers()}>{(layer) => <Row layer={layer} depth={0} folding={folding} />}</For>
        </div>
      </Show>
    </div>
  );
}
