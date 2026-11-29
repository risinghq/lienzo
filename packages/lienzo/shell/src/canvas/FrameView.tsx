import { onCleanup } from "solid-js";
import { BRIDGE } from "../../../src/protocol.ts";
import { documents, removeFrame, type Frame } from "../state/frames.ts";
import { forget } from "../state/pages.ts";
import { loaded } from "../state/project.ts";
import { selected, setSelected } from "../state/selection.ts";
import { source } from "../state/source.ts";
import { tierOf } from "../state/tier.ts";
import { blankPage, mirrored } from "./mirrored.ts";

const MARK = "data-lienzo-bridge";

function addScript(
  page: Document,
  source: string,
  module: boolean,
  mark?: string,
) {
  const script = page.createElement("script");
  if (module) script.type = "module";
  if (mark) script.setAttribute(mark, "");
  script.src = source;
  page.head.append(script);
}

// A page the project's server renders may come without the bridge, and
// without Vite's client, which reloads it when its source changes. A page on
// the canvas's own origin gets both. A page on another origin is out of
// reach, and the server that serves it adds the bridge.
function equip(iframe: HTMLIFrameElement, client: string | null) {
  try {
    const page = iframe.contentDocument;
    if (!page?.head) return;

    if (!page.querySelector(`script[${MARK}]`))
      addScript(page, BRIDGE, false, MARK);
    if (client !== null && !page.querySelector(`script[src="${client}"]`)) {
      addScript(page, client, true);
    }
  } catch {
    // A page on another origin carries its own bridge.
  }
}

export function FrameView(props: { frame: Frame }) {
  let iframe!: HTMLIFrameElement;
  let stopMirror: (() => void) | undefined;
  let stopWatching: (() => void) | undefined;
  const tier = tierOf();

  function onFrameLoad() {
    if (source === "snapshot") stopMirror ??= mirrored(iframe, props.frame);
    else void loaded.then(({ client }) => equip(iframe, client));
  }

  function remove() {
    if (selected()?.frame === props.frame.id) setSelected(undefined);
    removeFrame(props.frame.id);
  }

  onCleanup(() => {
    stopWatching?.();
    documents.delete(props.frame.id);
    forget(props.frame.id);
    stopMirror?.();
  });

  return (
    <div class="shrink-0">
      <div
        class="group mb-2 flex items-center gap-2 text-muted"
        style={{ "font-size": "12px" }}
      >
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
          stopWatching = tier.watch(element);
        }}
        title={`${props.frame.path} ${props.frame.width}`}
        src={source === "live" ? props.frame.path : undefined}
        srcdoc={source === "snapshot" ? blankPage() : undefined}
        onLoad={onFrameLoad}
        class="block bg-white shadow-[0_1px_2px_rgb(0_0_0/0.08),0_8px_24px_rgb(0_0_0/0.06)]"
        style={{
          width: `${props.frame.width}px`,
          height: `${props.frame.height}px`,
          border: "0",
          "content-visibility": tier.parked() ? "hidden" : "visible",
        }}
      />
    </div>
  );
}
