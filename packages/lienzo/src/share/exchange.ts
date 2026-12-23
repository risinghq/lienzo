import { GUEST } from "../protocol.ts";
import { declined, type Approve } from "./consent.ts";
import {
  bytesOf,
  EMPTY,
  messageFrame,
  messageOf,
  type Frame,
  type RequestHead,
  type SocketHead,
} from "./frame.ts";

// What the dev server must not take from a viewer's request, or hand back as
// the relay carries it: the host and the body's framing belong to the hop.
const REQUEST_DROPPED = new Set(["host", "connection", "content-length", "origin", "referer"]);
const RESPONSE_DROPPED = new Set(["content-encoding", "content-length", "transfer-encoding"]);

// Joined as text: resolving a path that starts with `//` would name another host.
const addressOf = (site: string, path: string) => `${new URL(site).origin}${path}`;

// A redirect to the dev server's own origin becomes a path, which the viewer's
// browser resolves on the host it is on. Other origins stay as they are.
function viewerLocation(site: string, location: string): string {
  const target = new URL(location, site);

  return target.origin === new URL(site).origin
    ? `${target.pathname}${target.search}${target.hash}`
    : location;
}

function viewerHeaders(site: string, response: Response): [string, string][] {
  return [...response.headers]
    .filter(([name]) => !RESPONSE_DROPPED.has(name))
    .map(([name, value]) => [name, name === "location" ? viewerLocation(site, value) : value]);
}

const isEventStream = (response: Response) =>
  response.headers.get("content-type")?.startsWith("text/event-stream") ?? false;

type Options = {
  site: string;
  approve: Approve;
  send: (frame: Frame) => void;
};

// The dev server's side of one connection to the edge: it answers the requests
// and carries the websockets the edge relays, until `close`.
export function exchange({ site, approve, send }: Options) {
  const requests = new Map<number, AbortController>();
  const sockets = new Map<string, WebSocket>();

  async function sendParts(id: number, body: ReadableStream<Uint8Array<ArrayBuffer>>) {
    for await (const chunk of body) send({ head: { id, part: "chunk" }, body: chunk });
  }

  async function forward({ head, body }: Frame<RequestHead>, signal: AbortSignal) {
    const { id, method, path } = head;
    const hasBody = method !== "GET" && method !== "HEAD";
    const response = await fetch(addressOf(site, path), {
      method,
      headers: [
        ...head.headers.filter(([name]) => !REQUEST_DROPPED.has(name.toLowerCase())),
        [GUEST, "1"],
      ],
      body: hasBody ? body : undefined,
      redirect: "manual",
      signal,
    });

    const answer = { id, status: response.status, headers: viewerHeaders(site, response) };
    if (!response.body || !isEventStream(response)) {
      send({ head: answer, body: new Uint8Array(await response.arrayBuffer()) });
      return;
    }

    send({ head: { ...answer, open: true }, body: EMPTY });
    // A dev server that stops breaks the stream, which is one way it ends.
    await sendParts(id, response.body).catch(() => {});
    send({ head: { id, part: "end" }, body: EMPTY });
  }

  async function answer(request: Frame<RequestHead>) {
    const { id } = request.head;
    try {
      const refusal = await declined(request, addressOf(site, request.head.path), approve);
      if (refusal) return send(refusal);

      const abort = new AbortController();
      requests.set(id, abort);
      await forward(request, abort.signal);
    } catch (error) {
      send({
        head: { id, status: 502, headers: [["content-type", "text/plain"]] },
        body: bytesOf(`the dev server did not answer: ${(error as Error).message}`),
      });
    } finally {
      requests.delete(id);
    }
  }

  function openSocket(id: string, path: string, protocols: string[]) {
    const socket = new WebSocket(addressOf(site, path).replace(/^http/, "ws"), protocols);
    socket.binaryType = "arraybuffer";
    sockets.set(id, socket);

    socket.onmessage = ({ data }) => send(messageFrame(id, data as string | ArrayBuffer));
    socket.onclose = () => {
      if (sockets.delete(id)) send({ head: { socket: id, event: "close" }, body: EMPTY });
    };
  }

  function closeSocket(id: string) {
    const socket = sockets.get(id);
    sockets.delete(id);
    socket?.close();
  }

  // A page may speak before the dev server has accepted its socket.
  function pass(frame: Frame<SocketHead>) {
    const socket = sockets.get(frame.head.socket);
    if (socket?.readyState === WebSocket.CONNECTING) {
      socket.addEventListener("open", () => socket.send(messageOf(frame)), { once: true });
    } else if (socket?.readyState === WebSocket.OPEN) {
      socket.send(messageOf(frame));
    }
  }

  function receiveSocket(frame: Frame<SocketHead>) {
    const { head } = frame;
    if (head.event === "open") openSocket(head.socket, head.path, head.protocols);
    else if (head.event === "close") closeSocket(head.socket);
    else pass(frame);
  }

  return {
    async receive({ head, body }: Frame): Promise<void> {
      if ("socket" in head) receiveSocket({ head, body });
      else if ("part" in head) requests.get(head.id)?.abort();
      else if ("method" in head) await answer({ head, body });
    },
    close() {
      for (const request of requests.values()) request.abort();
      for (const id of [...sockets.keys()]) closeSocket(id);
    },
  };
}
