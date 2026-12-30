import X from "lucide-solid/icons/x";
import { createEffect, createSignal, on, onCleanup, Show, type JSX } from "solid-js";
import { BRIDGE, type ShownVersion } from "../../../src/protocol.ts";
import { pageAt } from "../server.ts";
import { tell } from "../state/bridge.ts";
import { openForFrame } from "../state/contextMenu.ts";
import { documents, removeFrames, type Frame } from "../state/frames.ts";
import { dragFrame, isFrameDragging } from "../state/frame-drag.ts";
import { selectedFrames, selectFrame } from "../state/selection.ts";
import { forget } from "../state/hearing.ts";
import { loaded } from "../state/project.ts";
import { isReady } from "../state/ready.ts";
import { source } from "../state/source.ts";
import { isLayer, isStill, tierOf } from "../state/tier.ts";
import { themeOf } from "../state/tokens.ts";
import { view } from "../state/view.ts";
import { Loading } from "./Loading.tsx";
import { blankPage, mirrored } from "./mirrored.ts";
import { Edges, Size } from "./Size.tsx";
import { Theme } from "./Theme.tsx";
import { Versions } from "./Versions.tsx";
import styles from "./FrameView.module.css";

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

function Head(props: { frame: Frame; children: JSX.Element }) {
  return (
    <div
      class={`${styles.head} text-small`}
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
  const [isLoaded, setIsLoaded] = createSignal(false);

  function onFrameLoad() {
    setIsLoaded(true);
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

  // Which version the page draws follows `shows`, so an undo or a redo that
  // puts it back reaches the page too.
  createEffect(
    on(
      () => JSON.stringify(props.frame.shows ?? null),
      (shown) => {
        const version = JSON.parse(shown) as ShownVersion | null;
        tell(props.frame.id, "show", { version, reveal: version !== null });
      },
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
    <div
      class={`${styles.frame} group`}
      data-frame={props.frame.id}
      data-frame-selected={selectedFrames().includes(props.frame.id) ? "" : undefined}
      style={{
        left: `${props.frame.x}px`,
        top: `${props.frame.y}px`,
        "--outline-width": `${2 / view().zoom}px`,
      }}
    >
      <Head frame={props.frame}>
        <Versions frame={props.frame} />
        <div
          class={`${styles.bar} text-muted`}
          onContextMenu={(event) => {
            event.preventDefault();
            openForFrame(props.frame.id, event);
          }}
        >
          <button
            type="button"
            class={styles.name}
            data-frame-name
            title={`Select frame ${props.frame.path} ${props.frame.width} × ${props.frame.height}`}
            aria-pressed={selectedFrames().includes(props.frame.id)}
            onPointerDown={(event) => dragFrame(event, props.frame.id)}
            onClick={(event) => {
              if (event.detail === 0 && !selectedFrames().includes(props.frame.id))
                selectFrame(props.frame.id, event.shiftKey);
            }}
          >
            <span class={styles.path}>{props.frame.path}</span>{" "}
            <span class={styles.size}>
              {props.frame.width} × {props.frame.height}
            </span>
          </button>
        </div>

        <div class={styles.controls} hidden={isFrameDragging()}>
          <Size frame={props.frame} />
          <button
            type="button"
            class={styles.remove}
            title="Remove frame"
            aria-label="Remove frame"
            onClick={() => removeFrames([props.frame.id])}
          >
            <X size={13} />
          </button>
          <Theme frame={props.frame} />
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
        <Show when={!isLoaded() && !isReady(props.frame.id)}>
          <Loading path={props.frame.path} />
        </Show>
        <Edges frame={props.frame} />
      </div>
    </div>
  );
}
