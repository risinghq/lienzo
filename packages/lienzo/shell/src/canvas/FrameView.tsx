import X from "lucide-solid/icons/x";
import { createEffect, on, onCleanup, type JSX } from "solid-js";
import { BRIDGE } from "../../../src/protocol.ts";
import { pageAt } from "../server.ts";
import { tell } from "../state/bridge.ts";
import { documents, removeFrames, type Frame } from "../state/frames.ts";
import { forget } from "../state/hearing.ts";
import { loaded } from "../state/project.ts";
import { source } from "../state/source.ts";
import { isLayer, isStill, tierOf } from "../state/tier.ts";
import { themeOf } from "../state/tokens.ts";
import { view } from "../state/view.ts";
import { blankPage, mirrored } from "./mirrored.ts";
import { Edges, Size } from "./Size.tsx";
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

// What stands above a frame. It keeps its size at every zoom, since a person
// also works with all the frames in view, and takes no room in the row.
function Head(props: { frame: Frame; children: JSX.Element }) {
  return (
    <div
      class="absolute bottom-full left-0 flex flex-col gap-1 pb-1.5 text-small focus-within:z-10 hover:z-10"
      style={{
        width: `${props.frame.width * view().zoom}px`,
        transform: `scale(${1 / view().zoom})`,
        "transform-origin": "0 100%",
      }}
    >
      {props.children}
    </div>
  );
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
      <Head frame={props.frame}>
        <Versions frame={props.frame} />
        <div class="group relative flex w-full items-center gap-2 overflow-hidden whitespace-nowrap text-muted focus-within:w-max focus-within:min-w-full focus-within:bg-ground hover:w-max hover:min-w-full hover:bg-ground">
          <span class="font-medium text-ink">{props.frame.path}</span>
          <Size frame={props.frame} />

          <Theme frame={props.frame} />

          <button
            type="button"
            class="ml-auto grid size-5 place-items-center rounded opacity-0 group-hover:opacity-100 hover:bg-line hover:text-ink focus-visible:opacity-100"
            title="Remove frame"
            aria-label="Remove frame"
            onClick={() => removeFrames([props.frame.id])}
          >
            <X size={13} />
          </button>
        </div>
      </Head>

      <div class="relative">
        <iframe
          ref={(element) => {
            iframe = element;
            documents.set(props.frame.id, element);
            stopWatching = tier.watch(element);
          }}
          title={`${props.frame.path} ${props.frame.width}`}
          src={source === "live" ? pageAt(props.frame.path) : undefined}
          srcdoc={source === "snapshot" ? blankPage() : undefined}
          onLoad={onFrameLoad}
          class="block scheme-light dark:scheme-dark bg-white shadow-[0_0_0_1px_var(--color-line),0_12px_40px_-12px_rgb(0_0_0/0.18)]"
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
        <Edges frame={props.frame} />
      </div>
    </div>
  );
}
