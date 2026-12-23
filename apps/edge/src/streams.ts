// The response, cut off when `signal` aborts if it is one that stays open: a
// websocket or an event stream. Any other response is returned as it is.
export function openUntil(signal: AbortSignal, response: Response): Response {
  if (response.webSocket) return socketUntil(signal, response, response.webSocket);

  const type = response.headers.get("content-type") ?? "";
  if (response.body && type.startsWith("text/event-stream")) {
    return eventsUntil(signal, response, response.body);
  }

  return response;
}

function eventsUntil(signal: AbortSignal, response: Response, events: ReadableStream): Response {
  const { readable, writable } = new IdentityTransformStream();
  // The body ends rather than fails, which the runtime would log as an uncaught
  // error. The pipe also breaks when the reader leaves, with nothing to close.
  events
    .pipeTo(writable, { signal, preventAbort: true })
    .catch(() => writable.close())
    .catch(() => {});

  return new Response(readable, response);
}

// 1005 and 1006 say that no code came, and a close frame may not carry them.
const sendable = (code: number) => (code === 1005 || code === 1006 ? 1000 : code);

function socketUntil(signal: AbortSignal, response: Response, inner: WebSocket): Response {
  const { 0: client, 1: outer } = new WebSocketPair();
  const revoke = () => {
    inner.close(1008, "revoked");
    outer.close(1008, "revoked");
  };

  for (const [from, to] of [
    [inner, outer],
    [outer, inner],
  ] as const) {
    from.binaryType = "arraybuffer";
    from.accept();
    from.addEventListener("message", ({ data }) => {
      if (to.readyState === WebSocket.OPEN) to.send(data as string | ArrayBuffer);
    });
    from.addEventListener("close", ({ code, reason }) => {
      signal.removeEventListener("abort", revoke);
      to.close(sendable(code), reason);
    });
    from.addEventListener("error", () => to.close(1011, "the other side failed"));
  }

  if (signal.aborted) revoke();
  else signal.addEventListener("abort", revoke, { once: true });

  return new Response(null, {
    status: response.status,
    webSocket: client,
    headers: response.headers,
  });
}
