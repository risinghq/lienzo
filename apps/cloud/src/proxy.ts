import type { Server, ServerWebSocket } from "bun";

// The cookies the cloud sets. The sandbox runs the project's code, so they
// never reach it.
export const COOKIES = ["lienzo_user", "lienzo_open"];

// What a proxied socket carries from its upgrade to its open.
type Message = string | Uint8Array<ArrayBuffer>;

export type Tunnel = { url: string; protocols: string[]; upstream?: WebSocket; queue: Message[] };

// The request's headers as the sandbox should see them. The dev server checks
// `Host` against the hosts it allows, and Vite allows only its own, so the
// request names the sandbox's address.
function headersFor(request: Request, target: URL): Headers {
  const headers = new Headers(request.headers);
  headers.set("host", target.host);
  if (headers.has("origin")) headers.set("origin", target.origin);
  const kept = (headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !COOKIES.includes(part.split("=")[0]!));
  if (kept.length > 0) headers.set("cookie", kept.join("; "));
  else headers.delete("cookie");

  return headers;
}

// Passes an HTTP request to the sandbox and streams its answer back, so the
// canvas's event stream stays open. A WebSocket upgrade becomes a Tunnel.
export async function proxy(
  request: Request,
  server: Server<Tunnel>,
  target: URL,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  const to = new URL(url.pathname + url.search, target);

  if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
    to.protocol = "ws:";
    const protocols = (request.headers.get("sec-websocket-protocol") ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);
    const upgraded = server.upgrade(request, {
      data: { url: to.href, protocols, queue: [] },
      headers: protocols.length > 0 ? { "sec-websocket-protocol": protocols[0]! } : {},
    });

    return upgraded ? undefined : new Response("the upgrade failed", { status: 400 });
  }

  server.timeout(request, 0);
  const answer = await fetch(to, {
    method: request.method,
    headers: headersFor(request, target),
    body: request.body,
    redirect: "manual",
    decompress: false,
  });

  return new Response(answer.body, { status: answer.status, headers: answer.headers });
}

// Joins the browser's socket to one on the sandbox, holding the browser's
// messages until the sandbox's socket opens.
export const tunnel = {
  open(socket: ServerWebSocket<Tunnel>) {
    const upstream = new WebSocket(socket.data.url, socket.data.protocols);
    upstream.binaryType = "arraybuffer";
    socket.data.upstream = upstream;
    upstream.onopen = () => {
      for (const message of socket.data.queue) upstream.send(message);
      socket.data.queue = [];
    };
    upstream.onmessage = (event) => socket.send(event.data as string | ArrayBuffer);
    // 1005, 1006 and 1015 report a close; a peer may not send them.
    upstream.onclose = (event) =>
      socket.close([1005, 1006, 1015].includes(event.code) ? 1000 : event.code);
    upstream.onerror = () => socket.close(1011);
  },
  message(socket: ServerWebSocket<Tunnel>, received: string | Buffer) {
    const message = typeof received === "string" ? received : new Uint8Array(received);
    const upstream = socket.data.upstream;
    if (upstream?.readyState === WebSocket.OPEN) upstream.send(message);
    else socket.data.queue.push(message);
  },
  close(socket: ServerWebSocket<Tunnel>) {
    socket.data.upstream?.close();
  },
};
