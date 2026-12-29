import { createMemo, createSignal, onCleanup } from "solid-js";

// The rows kept ready past each edge of the view, so a scroll shows no gap.
const SPARE = 12;

// Which rows of a long list are in view, for a list that mounts only those: a
// page can hold thousands of elements. Every row is `rowHeight` px tall.
export function createViewport(rowHeight: number) {
  let scroller: HTMLElement | undefined;
  const [top, setTop] = createSignal(0);
  const [height, setHeight] = createSignal(0);

  const resized = new ResizeObserver(() => setHeight(scroller!.clientHeight));
  onCleanup(() => resized.disconnect());

  const first = createMemo(() => Math.max(0, Math.floor(top() / rowHeight) - SPARE));
  const last = createMemo(() => Math.ceil((top() + height()) / rowHeight) + SPARE);

  return {
    first,
    last,

    attach(element: HTMLElement) {
      resized.disconnect();
      scroller = element;
      resized.observe(element);
    },

    scrolled: () => setTop(scroller!.scrollTop),

    // Scrolls no more than it takes to show the whole row.
    reveal(index: number) {
      if (!scroller) return;

      const start = index * rowHeight;
      const end = start + rowHeight - scroller.clientHeight;
      if (scroller.scrollTop > start) scroller.scrollTop = start;
      else if (scroller.scrollTop < end) scroller.scrollTop = end;
      setTop(scroller.scrollTop);
    },
  };
}
