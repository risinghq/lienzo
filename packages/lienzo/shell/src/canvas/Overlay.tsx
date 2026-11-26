import { createSignal, onCleanup, Show } from "solid-js";
import { documents } from "../state/frames.ts";
import { hovered, nodeOf, selected, type Target } from "../state/selection.ts";

type Box = { x: number; y: number; width: number; height: number; label: string };

// A node's box in the canvas window, cut to the part its frame shows.
function boxOf(target: Target | undefined): Box | undefined {
  if (!target) return undefined;

  const iframe = documents.get(target.frame);
  const node = nodeOf(target);
  if (!iframe || !node) return undefined;

  const outer = iframe.getBoundingClientRect();
  const inner = node.getBoundingClientRect();
  const scale = outer.width / iframe.offsetWidth;

  const left = Math.max(outer.left, outer.left + inner.left * scale);
  const top = Math.max(outer.top, outer.top + inner.top * scale);
  const right = Math.min(outer.right, outer.left + inner.right * scale);
  const bottom = Math.min(outer.bottom, outer.top + inner.bottom * scale);
  if (right <= left || bottom <= top) return undefined;

  const size = `${Math.round(inner.width)} × ${Math.round(inner.height)}`;
  const label = `${node.tagName.toLowerCase()} ${size}`;

  return { x: left, y: top, width: right - left, height: bottom - top, label };
}

function same(a: Box | undefined, b: Box | undefined): boolean {
  return a?.x === b?.x && a?.y === b?.y && a?.width === b?.width && a?.height === b?.height;
}

function place(box: Box) {
  return {
    left: `${box.x}px`,
    top: `${box.y}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  };
}

// Draws the hover and selection boxes over the frames. Pages scroll, reflow
// and hot reload on their own, so the boxes are measured every animation
// frame instead of on a list of events that could miss one.
export function Overlay() {
  const [hoverBox, setHoverBox] = createSignal<Box | undefined>(undefined, { equals: same });
  const [selectBox, setSelectBox] = createSignal<Box | undefined>(undefined, { equals: same });

  let handle = requestAnimationFrame(function measure() {
    setHoverBox(boxOf(hovered()));
    setSelectBox(boxOf(selected()));

    handle = requestAnimationFrame(measure);
  });

  onCleanup(() => cancelAnimationFrame(handle));

  return (
    <div class="pointer-events-none fixed inset-0 z-10" data-overlay>
      <Show when={hoverBox()}>
        {(box) => <div class="absolute outline outline-1 outline-accent/60" style={place(box())} />}
      </Show>

      <Show when={selectBox()}>
        {(box) => (
          <div
            class="absolute outline outline-2 outline-accent"
            data-selection
            style={place(box())}
          >
            <span
              class="absolute left-0 bg-accent px-1 font-mono whitespace-nowrap text-white"
              style={{ bottom: "100%", "font-size": "10px", "line-height": "16px" }}
            >
              {box().label}
            </span>
          </div>
        )}
      </Show>
    </div>
  );
}
