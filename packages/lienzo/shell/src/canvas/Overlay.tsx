import { createSignal, onCleanup, Show } from "solid-js";
import { documents } from "../state/frames.ts";
import { boxes } from "../state/pages.ts";
import { hovered, selected, type Target } from "../state/selection.ts";

type Box = { x: number; y: number; width: number; height: number; label: string };

// A node's box in the canvas window, cut to the part its frame shows. The
// page reports the box in its own viewport; the frame's place and scale on the
// canvas change without the page knowing.
function boxOf(target: Target | undefined, kind: "hover" | "selected"): Box | undefined {
  if (!target) return undefined;

  const iframe = documents.get(target.frame);
  const inner = boxes[target.frame]?.[kind];
  if (!iframe || !inner) return undefined;

  const outer = iframe.getBoundingClientRect();
  const scale = outer.width / iframe.offsetWidth;

  const left = Math.max(outer.left, outer.left + inner.x * scale);
  const top = Math.max(outer.top, outer.top + inner.y * scale);
  const right = Math.min(outer.right, outer.left + (inner.x + inner.width) * scale);
  const bottom = Math.min(outer.bottom, outer.top + (inner.y + inner.height) * scale);
  if (right <= left || bottom <= top) return undefined;

  const size = `${Math.round(inner.width)} × ${Math.round(inner.height)}`;
  const label = `${inner.tag} ${size}`;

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

// Draws the hover and selection boxes over the frames. The pages report their
// boxes as they move; the canvas pans and zooms the frames on its own, so the
// boxes are placed every animation frame.
export function Overlay() {
  const [hoverBox, setHoverBox] = createSignal<Box | undefined>(undefined, { equals: same });
  const [selectBox, setSelectBox] = createSignal<Box | undefined>(undefined, { equals: same });

  let handle = requestAnimationFrame(function measure() {
    setHoverBox(boxOf(hovered(), "hover"));
    setSelectBox(boxOf(selected(), "selected"));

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
              class="absolute left-0 bg-accent px-1 font-mono whitespace-nowrap text-on-accent"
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
