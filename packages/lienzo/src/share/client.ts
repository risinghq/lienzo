import { MirrorHost } from "../mirror/host.ts";
import type { Order } from "../mirror/transport.ts";
import type { Approve } from "./consent.ts";
import { exchange } from "./exchange.ts";
import { CARRIES_SOCKETS, decode, encode } from "./frame.ts";

export type Shared = {
  id: string;
  link: string;
  close: () => void;
};

type Options = {
  site: string;
  edge: string;
  token: string;
  name: string;
  fetch?: typeof fetch;
  approve?: Approve;
  // How long to wait before the nth reconnect, in milliseconds.
  backoff?: (attempt: number) => number;
};

const RETRY_LIMIT = 10_000;

// Registers a share at the edge and keeps the websocket to it open, answering
// each request the edge relays from `site`. The link is the edge's answer.
// A dropped socket is opened again until `close`.
export async function share(options: Options): Promise<Shared> {
  const call = options.fetch ?? fetch;
  const registered = await call(new URL("/shares", options.edge), {
    method: "POST",
    headers: { authorization: `Bearer ${options.token}` },
    body: JSON.stringify({ name: options.name }),
  });
  if (!registered.ok)
    throw new Error(`${options.edge} refused the share: ${await registered.text()}`);
  const { id, link, connect } = (await registered.json()) as {
    id: string;
    link: string;
    connect: string;
  };

  let closed = false;
  let socket: WebSocket | undefined;
  const mirror = new MirrorHost({
    site: options.site,
    send: (delivery) => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(delivery));
    },
  });
  const backoff = options.backoff ?? ((attempt) => Math.min(RETRY_LIMIT, 250 * 2 ** attempt));

  const open = (attempt: number) => {
    if (closed) return;
    const next = new WebSocket(connect, {
      headers: { authorization: `Bearer ${options.token}`, [CARRIES_SOCKETS]: "1" },
    } as unknown as string[]);
    next.binaryType = "arraybuffer";
    socket = next;
    const relayed = exchange({
      site: options.site,
      approve: options.approve ?? (async () => false),
      send: (frame) => {
        if (next.readyState === WebSocket.OPEN) next.send(encode(frame));
      },
    });

    next.onopen = () => {
      attempt = 0;
    };
    next.onmessage = (event) => {
      if (typeof event.data === "string") mirror.order(JSON.parse(event.data) as Order);
      else void relayed.receive(decode(event.data as ArrayBuffer));
    };
    next.onclose = () => {
      relayed.close();
      if (!closed) setTimeout(() => open(attempt + 1), backoff(attempt));
    };
  };
  open(0);

  return {
    id,
    link,
    close: () => {
      closed = true;
      socket?.close();
      void mirror.close();
    },
  };
}
