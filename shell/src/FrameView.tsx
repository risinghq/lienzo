import { onCleanup } from "solid-js";
import { ATTRIBUTE } from "../../src/protocol.ts";
import {
  documents,
  removeFrame,
  setHovered,
  setSelected,
  zoomAt,
  type Frame,
  type Target,
} from "./state.ts";

function targetOf(frame: Frame, event: Event): Target | undefined {
  const node = (event.target as Element | null)?.closest(`[${ATTRIBUTE}]`);
  const at = node?.getAttribute(ATTRIBUTE);
  if (!node || !at) return undefined;
  const same = node.ownerDocument.querySelectorAll(`[${ATTRIBUTE}="${CSS.escape(at)}"]`);
  return { frame: frame.id, at, index: [...same].indexOf(node) };
}

export function FrameView(props: { frame: Frame; onKey: (event: KeyboardEvent) => void }) {
  let iframe!: HTMLIFrameElement;

  // The page is a real document with its own events. In the canvas a click
  // selects, so the page's own handlers must not see it.
  function wire() {
    const page = iframe.contentDocument;
    if (!page) return;
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    page.addEventListener("mousemove", (event) => setHovered(targetOf(props.frame, event)));
    page.addEventListener("mouseleave", () => setHovered(undefined));
    page.addEventListener(
      "click",
      (event) => {
        swallow(event);
        setSelected(targetOf(props.frame, event));
      },
      true,
    );
    for (const type of ["mousedown", "pointerdown", "submit", "dblclick"]) {
      page.addEventListener(type, swallow, true);
    }
    page.addEventListener("keydown", props.onKey);
    // The window hears a key only while it has focus, and a frame may hold it.
    page.addEventListener("keyup", (event) =>
      window.dispatchEvent(new KeyboardEvent("keyup", event)),
    );
    page.addEventListener(
      "wheel",
      (event) => {
        // A plain wheel scrolls the page. A pinch, or ctrl and wheel, zooms the canvas.
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const box = iframe.getBoundingClientRect();
        const scale = box.width / iframe.offsetWidth;
        zoomAt(
          box.x + event.clientX * scale,
          box.y + event.clientY * scale,
          Math.exp(-event.deltaY / 200),
        );
      },
      { passive: false },
    );
  }

  onCleanup(() => documents.delete(props.frame.id));

  return (
    <div class="shrink-0">
      <div class="group mb-2 flex items-center gap-2 text-muted" style={{ "font-size": "12px" }}>
        <span class="font-mono text-ink">{props.frame.path}</span>
        <span>
          {props.frame.width} × {props.frame.height}
        </span>
        <button
          class="ml-auto rounded px-1 opacity-0 hover:bg-line group-hover:opacity-100"
          title="Quitar marco"
          onClick={() => removeFrame(props.frame.id)}
        >
          ×
        </button>
      </div>
      <iframe
        ref={(element) => {
          iframe = element;
          documents.set(props.frame.id, element);
        }}
        title={`${props.frame.path} ${props.frame.width}`}
        src={props.frame.path}
        onLoad={wire}
        class="block bg-white shadow-[0_1px_2px_rgb(0_0_0/0.08),0_8px_24px_rgb(0_0_0/0.06)]"
        style={{ width: `${props.frame.width}px`, height: `${props.frame.height}px`, border: "0" }}
      />
    </div>
  );
}
