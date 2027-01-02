import { createEffect, createMemo, onCleanup, untrack } from "solid-js";
import {
  BRIDGE,
  HAS_BRIDGE,
  INLINE,
  windowName,
  type ShownVersion,
} from "../../../src/protocol.ts";
import { pageAt } from "../server.ts";
import { tell } from "../state/frames/bridge.ts";
import { documents, type Frame } from "../state/frames/frames.ts";
import { pageLoaded } from "../state/frames/ready.ts";
import { sleep } from "../state/hearing.ts";
import { loaded } from "../state/link/project.ts";
import { source } from "../state/link/source.ts";
import { isLayer, isStill, tierOf } from "../state/frames/tier.ts";
import { themeOf } from "../state/source/tokens.ts";
import { blankPage, mirrored } from "./mirrored.ts";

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

    const hasBridge =
      HAS_BRIDGE in iframe.contentWindow! || page.querySelector(`script[${INLINE}]`) !== null;
    if (!hasBridge) addScript(page, BRIDGE, false, INLINE);
    if (client !== null && !page.querySelector(`script[src="${client}"]`)) {
      addScript(page, client, true);
    }
  } catch {
    return;
  }
}

// The page of a frame while it runs.
export function LivePage(props: { frame: Frame }) {
  const id = untrack(() => props.frame.id);
  const tier = tierOf();
  let iframe!: HTMLIFrameElement;
  let stopMirror: (() => void) | undefined;
  let stopWatching: (() => void) | undefined;

  function onLoad() {
    pageLoaded(id);
    if (source === "snapshot") stopMirror ??= mirrored(iframe, props.frame);
    else void loaded.then(({ client }) => equip(iframe, client));
  }

  // A page that loads while still hears it when its bridge is ready.
  createEffect(isStill, (still) => void tell(id, "still", { on: still }), { defer: true });

  const theme = createMemo(() => JSON.stringify(themeOf(props.frame) ?? null));
  createEffect(theme, (now) => void tell(id, "theme", { theme: JSON.parse(now) }), { defer: true });

  // Which version the page draws follows `shows`, so an undo or a redo that
  // puts it back reaches the page too.
  const shows = createMemo(() => JSON.stringify(props.frame.shows ?? null));
  createEffect(
    shows,
    (now) => {
      const version = JSON.parse(now) as ShownVersion | null;
      tell(id, "show", { version, reveal: version !== null });
    },
    { defer: true },
  );

  // The page reads the state it opens in from its window's name as it loads.
  const name = createMemo(() => windowName(props.frame));
  createEffect(
    name,
    (now) => {
      iframe.name = now;
      if (source === "live") iframe.src = pageAt(props.frame.path);
    },
    { defer: true },
  );

  onCleanup(() => {
    stopWatching?.();
    documents.delete(id);
    sleep(id);
    stopMirror?.();
  });

  return (
    <iframe
      ref={(element) => {
        iframe = element;
        documents.set(id, element);
        stopWatching = tier.watch(element);
      }}
      name={untrack(name)}
      title={`${props.frame.path} ${props.frame.width}`}
      src={source === "live" ? pageAt(props.frame.path) : undefined}
      srcdoc={source === "snapshot" ? blankPage() : undefined}
      onLoad={onLoad}
      class="block scheme-light dark:scheme-dark bg-white"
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
  );
}
