import { BRIDGE } from "../../../src/protocol.ts";
import { KEEP, Mirror } from "../../../src/mirror/apply.ts";
import { MIRROR_PATH, type Delivery } from "../../../src/mirror/transport.ts";
import type { Frame } from "../state/frames/frames.ts";

// A closed socket retries after a second, then backs off, so a tab left on a
// stopped session does not call the edge every second.
const RECONNECT_MS = 1000;
const RECONNECT_MAX_MS = 60_000;

export const keyOf = ({ width, height, path }: Frame) => `${width}x${height}:${path}`;

export const blankPage = () =>
  `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="script-src 'self'; object-src 'none'; frame-src 'none'" ${KEEP}></head><body></body></html>`;

function keep(page: Document, element: HTMLElement) {
  element.setAttribute(KEEP, "");
  page.head.append(element);
}

function prepare(page: Document, frame: Frame) {
  const base = page.createElement("base");
  base.href = new URL(frame.path, location.href).href;
  keep(page, base);

  const bridge = page.createElement("script");
  bridge.src = BRIDGE;
  keep(page, bridge);
}

function socketUrl(frame: Frame): string {
  const url = new URL(MIRROR_PATH, location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("frame", keyOf(frame));

  return url.href;
}

export function mirrored(iframe: HTMLIFrameElement, frame: Frame): () => void {
  const page = iframe.contentDocument!;
  const mirror = new Mirror(page);
  let socket: WebSocket | undefined;
  let stopped = false;

  prepare(page, frame);

  let delay = RECONNECT_MS;

  const open = () => {
    socket = new WebSocket(socketUrl(frame));
    socket.onopen = () => {
      delay = RECONNECT_MS;
    };
    socket.onmessage = (event) => mirror.apply((JSON.parse(event.data) as Delivery).packet);
    socket.onclose = () => {
      if (stopped) return;
      setTimeout(open, delay);
      delay = Math.min(delay * 2, RECONNECT_MAX_MS);
    };
  };
  open();

  return () => {
    stopped = true;
    socket?.close();
  };
}
