import { MirrorHost } from "../mirror/host.ts";
import type { Order } from "../mirror/transport.ts";
import { declined, type Approve } from "./consent.ts";
import { decode, encode, type Frame } from "./frame.ts";

// What the dev server must not take from a viewer's request, or hand back as
// the relay carries it: the host and the body's framing belong to the hop.
const REQUEST_DROPPED = new Set(["host", "connection", "content-length", "origin", "referer"]);
const RESPONSE_DROPPED = new Set(["content-encoding", "content-length", "transfer-encoding"]);

// A redirect to the dev server's own origin becomes a path, which the viewer's
// browser resolves on the host it is on. Other origins stay as they are.
function viewerLocation(site: string, location: string): string {
  const target = new URL(location, site);

  return target.origin === new URL(site).origin
    ? `${target.pathname}${target.search}${target.hash}`
    : location;
}

// The dev server's answer to a request the edge relayed. A redirect goes back
// to the viewer's browser, which follows it on its own host.
export async function answer(site: string, request: Frame): Promise<Frame> {
  const head = request.head;
  if (!("method" in head)) throw new Error("not a request");

  const headers = head.headers.filter(([name]) => !REQUEST_DROPPED.has(name.toLowerCase()));
  const hasBody = head.method !== "GET" && head.method !== "HEAD";

  try {
    const response = await fetch(new URL(head.path, site), {
      method: head.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: "manual",
    });

    return {
      head: {
        id: head.id,
        status: response.status,
        headers: [...response.headers]
          .filter(([name]) => !RESPONSE_DROPPED.has(name))
          .map(([name, value]) => [
            name,
            name === "location" ? viewerLocation(site, value) : value,
          ]),
      },
      body: new Uint8Array(await response.arrayBuffer()),
    };
  } catch (error) {
    return {
      head: { id: head.id, status: 502, headers: [["content-type", "text/plain"]] },
      body: new TextEncoder().encode(`the dev server did not answer: ${(error as Error).message}`),
    };
  }
}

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
      headers: { authorization: `Bearer ${options.token}` },
    } as unknown as string[]);
    next.binaryType = "arraybuffer";
    socket = next;

    next.onopen = () => {
      attempt = 0;
    };
    next.onmessage = async (event) => {
      if (typeof event.data === "string") return mirror.order(JSON.parse(event.data) as Order);
      const request = decode(event.data as ArrayBuffer);
      const response =
        (await declined(request, options.approve ?? (async () => false))) ??
        (await answer(options.site, request));
      if (next.readyState === WebSocket.OPEN) next.send(encode(response));
    };
    next.onclose = () => {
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
