import { createEffect, on, onCleanup } from "solid-js";
import { BRIDGE } from "../../../src/protocol.ts";
import { tell } from "../state/bridge.ts";
import { documents, removeFrames, type Frame } from "../state/frames.ts";
import { forget } from "../state/hearing.ts";
import { loaded } from "../state/project.ts";
import { source } from "../state/source.ts";
import { isLayer, isStill, tierOf } from "../state/tier.ts";
import { themeOf } from "../state/tokens.ts";
import { blankPage, mirrored } from "./mirrored.ts";
import { Theme } from "./Theme.tsx";
import { Versions } from "./Versions.tsx";

const MARK = "data-lienzo-bridge";

function addScript(page: Document, source: string, module: boolean, mark?: string) {
  const script = page.createElement("script");
  if (module) script.type = "module";
  if (mark) script.setAttribute(mark, "");
  script.src = source;
  page.head.append(script);
}

function equip(iframe: HTMLIFrameElement, client: string | null) {
  try {
    const page = iframe.contentDocument;
    if (!page?.head) return;

    if (!page.querySelector(`script[${MARK}]`)) addScript(page, BRIDGE, false, MARK);
    if (client !== null && !page.querySelector(`script[src="${client}"]`)) {
      addScript(page, client, true);
    }
  } catch {
    return;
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

  // A page that loads while still hears it when its bridge is ready.
  createEffect(
    on(isStill, (still) => tell(props.frame.id, "still", { on: still }), { defer: true }),
  );

  createEffect(
    on(
      () => JSON.stringify(themeOf(props.frame) ?? null),
      (theme) => tell(props.frame.id, "theme", { theme: JSON.parse(theme) }),
      { defer: true },
    ),
  );

  onCleanup(() => {
    stopWatching?.();
    documents.delete(props.frame.id);
    forget(props.frame.id);
    stopMirror?.();
  });

  return (
    <div class="relative shrink-0" data-frame={props.frame.id}>
      <Versions frame={props.frame} />
      <div class="group mb-2 flex items-center gap-2 text-muted" style={{ "font-size": "12px" }}>
        <span class="font-mono text-ink">{props.frame.path}</span>
        <span>
          {props.frame.width} × {props.frame.height}
        </span>

        <Theme frame={props.frame} />

        <button
          type="button"
          class="ml-auto rounded px-1 opacity-0 hover:bg-line group-hover:opacity-100"
          title="Remove frame"
          aria-label="Remove frame"
          onClick={() => removeFrames([props.frame.id])}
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
        class="block scheme-light dark:scheme-dark bg-white shadow-[0_0_0_1px_rgb(255_255_255/0.08),0_16px_48px_rgb(0_0_0/0.5)]"
        style={{
          width: `${props.frame.width}px`,
          height: `${props.frame.height}px`,
          border: "0",
          // A framed page reads it as the system's scheme.
          "color-scheme": themeOf(props.frame)?.scheme,
          "content-visibility": tier.isNear() ? "visible" : "hidden",
          // Its own layer, so moving a still page paints nothing.
          "will-change": isLayer() ? "transform" : "auto",
        }}
      />
    </div>
  );
}
