import { onCleanup } from "solid-js";
import { documents, removeFrame, type Frame } from "../state/frames.ts";
import { watchPage } from "../state/layers.ts";
import { loaded } from "../state/project.ts";
import { selected, setHovered, setSelected, targetOf } from "../state/selection.ts";
import { zoomByWheel } from "../state/view.ts";
import { onKeyDown } from "./keys.ts";

// Events a page would act on. In the canvas a click selects, so the page's
// own handlers must not see them.
const SWALLOWED = ["mousedown", "pointerdown", "submit", "dblclick"];

function swallow(event: Event) {
  event.preventDefault();
  event.stopPropagation();
}

// A page the project's server renders may come without Vite's client, and
// then does not reload when its source changes.
function addClient(page: Document, source: string | null) {
  if (source === null || page.querySelector(`script[src="${source}"]`)) return;

  const client = page.createElement("script");
  client.type = "module";
  client.src = source;
  page.head.append(client);
}

// Connects a loaded page to the canvas: hover, select, keys and zoom.
function wire(frame: Frame, iframe: HTMLIFrameElement) {
  const page = iframe.contentDocument;
  if (!page) return;

  void loaded.then(({ client }) => addClient(page, client));
  watchPage(page);

  page.addEventListener("mousemove", (event) => setHovered(targetOf(frame.id, event)));
  page.addEventListener("mouseleave", () => setHovered(undefined));

  const select = (event: Event) => {
    swallow(event);
    setSelected(targetOf(frame.id, event));
  };
  page.addEventListener("click", select, true);
  for (const type of SWALLOWED) page.addEventListener(type, swallow, true);

  // The window hears a key only while it has focus, and a frame may hold it.
  page.addEventListener("keydown", onKeyDown);
  page.addEventListener("keyup", (event) => {
    window.dispatchEvent(new KeyboardEvent("keyup", event));
  });

  // A plain wheel scrolls the page. A pinch, or ctrl and wheel, zooms the canvas.
  const zoom = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();

    const box = iframe.getBoundingClientRect();
    const scale = box.width / iframe.offsetWidth;

    zoomByWheel(box.x + event.clientX * scale, box.y + event.clientY * scale, event.deltaY);
  };
  page.addEventListener("wheel", zoom, { passive: false });
}

export function FrameView(props: { frame: Frame }) {
  let iframe!: HTMLIFrameElement;

  function remove() {
    if (selected()?.frame === props.frame.id) setSelected(undefined);
    removeFrame(props.frame.id);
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
          onClick={remove}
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
        onLoad={() => wire(props.frame, iframe)}
        class="block bg-white shadow-[0_1px_2px_rgb(0_0_0/0.08),0_8px_24px_rgb(0_0_0/0.06)]"
        style={{ width: `${props.frame.width}px`, height: `${props.frame.height}px`, border: "0" }}
      />
    </div>
  );
}
