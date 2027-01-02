import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  flush,
  For,
  untrack,
} from "solid-js";
import { openForElement } from "../state/frames/contextMenu.ts";
import { keyOf } from "../state/frames/layers.ts";
import { isSame, select, selectAll, selected, selection } from "../state/frames/selection.ts";
import { dragged } from "./drag.ts";
import { Row, ROW_HEIGHT } from "./Row.tsx";
import type { RowData } from "./rows.ts";
import { createViewport } from "./viewport.ts";

type TreeProps = {
  rows: RowData[];
  isSearching: boolean;
  isOpen(key: string): boolean;
  onToggle(key: string): void;
  ref(focus: (firstMatch?: boolean) => void): void;
};

export function Tree(props: TreeProps) {
  let tree: HTMLDivElement | undefined;
  const id = createUniqueId();
  const idOf = (key: string) => `${id}-${encodeURIComponent(key)}`;
  const [current, setCurrent] = createSignal<string>();
  const indexes = createMemo(() => new Map(props.rows.map(({ key }, index) => [key, index])));
  const active = createMemo(() => props.rows[indexes().get(current() ?? "") ?? 0]);
  const viewport = createViewport(ROW_HEIGHT);

  const mounted = createMemo(() => {
    const near = props.rows.slice(viewport.first(), viewport.last());
    for (const held of [active(), dragged()]) {
      if (held && indexes().has(held.key) && !near.includes(held)) near.push(held);
    }

    return near.sort((one, other) => indexes().get(one.key)! - indexes().get(other.key)!);
  });

  function focus() {
    // The row that was just chosen, and its place.
    flush();
    const row = active();
    if (!row) return;

    viewport.reveal(indexes().get(row.key)!);
    tree?.focus({ preventScroll: true });
  }

  function choose(row: RowData | undefined, add = false) {
    if (!row) return;

    setCurrent(row.key);
    const others = selection().filter((target) => !isSame(target, row.target));
    if (add && others.length < selection().length) selectAll([...others, row.target]);
    else select(row.target, add);
    focus();
  }

  function openMenu(row: RowData | undefined, event: MouseEvent) {
    if (!row) return;

    event.preventDefault();
    event.stopPropagation();
    openForElement(row.target, event);
    setCurrent(row.key);
  }

  props.ref((firstMatch) => {
    const row = firstMatch ? props.rows.find((row) => row.matches) : active();
    choose(row);
  });

  createEffect(selected, (target) => {
    const key = target && keyOf(target);
    if (key && untrack(indexes).has(key)) setCurrent(key);
  });

  createEffect(active, (row) => {
    if (row) viewport.reveal(untrack(indexes).get(row.key)!);
  });

  function walk(event: KeyboardEvent) {
    if (!(event.target as Element).matches('[role="tree"], [role="treeitem"]')) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const row = active();
    if (!row) return;
    const index = indexes().get(row.key)!;
    const key = event.key;
    const vertical = key === "ArrowDown" || key === "ArrowUp";
    if (event.shiftKey && !vertical) return;
    if (!vertical && !["ArrowRight", "ArrowLeft", "Home", "End"].includes(key)) return;

    event.preventDefault();
    event.stopPropagation();
    if (vertical) choose(props.rows[index + (key === "ArrowDown" ? 1 : -1)], event.shiftKey);
    else if (key === "Home") choose(props.rows[0]);
    else if (key === "End") choose(props.rows.at(-1));
    else if (key === "ArrowRight" && row.isParent) {
      if (!props.isOpen(row.key)) props.onToggle(row.key);
      else choose(props.rows[index + 1]);
    } else if (key === "ArrowLeft") {
      if (row.isParent && props.isOpen(row.key) && !props.isSearching) props.onToggle(row.key);
      else if (row.parent) choose(props.rows[indexes().get(row.parent)!]);
    }
  }

  return (
    <div ref={viewport.attach} class="min-h-0 flex-1 overflow-y-auto" onScroll={viewport.scrolled}>
      <div
        ref={tree}
        role="tree"
        aria-label="Layers"
        aria-multiselectable="true"
        aria-activedescendant={active() ? idOf(active()!.key) : undefined}
        tabindex={0}
        class="group/tree relative outline-none"
        style={{ height: `${props.rows.length * ROW_HEIGHT}px` }}
        onKeyDown={walk}
        // The menu key asks on the tree, which holds the focus of its rows.
        onContextMenu={(event) => openMenu(active(), event)}
        onFocus={(event) => {
          if (event.relatedTarget instanceof Node && tree?.contains(event.relatedTarget)) return;

          const row = active();
          if (event.target === tree && row && !isSame(selected(), row.target)) choose(row);
        }}
      >
        <For each={mounted()}>
          {(row) => (
            <Row
              row={row}
              id={idOf(row.key)}
              index={indexes().get(row.key) ?? 0}
              isActive={active()?.key === row.key}
              isOpen={props.isOpen(row.key)}
              isSearching={props.isSearching}
              onKeyDown={walk}
              onSelect={(add) => {
                select(row.target, add);
                setCurrent(row.key);
                focus();
              }}
              onMenu={(event) => openMenu(row, event)}
              onToggle={() => props.onToggle(row.key)}
            />
          )}
        </For>
      </div>
    </div>
  );
}
