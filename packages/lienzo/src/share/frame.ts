export type RequestHead = {
  id: number;
  method: string;
  path: string;
  headers: [string, string][];
};

// With `open`, the body follows in parts until one says `end`.
export type ResponseHead = {
  id: number;
  status: number;
  headers: [string, string][];
  open?: true;
};

// `cancel` goes to the developer, when nobody reads the body any more.
export type PartHead = { id: number; part: "chunk" | "end" | "cancel" };

export type SocketHead =
  | { socket: string; event: "open"; path: string; protocols: string[] }
  | { socket: string; event: "text" | "binary" | "close" };

export type Head = RequestHead | ResponseHead | PartHead | SocketHead;

// One message on the relay's websocket. A message is the head's length as four
// big-endian bytes, the head as JSON, and the body's bytes.
export type Frame<H extends Head = Head> = { head: H; body: Uint8Array<ArrayBuffer> };

// The header a developer's client sets when it can carry a page's websockets.
export const CARRIES_SOCKETS = "x-lz-sockets";

export const EMPTY = new Uint8Array(0);

// The copy makes the type say what is true: the bytes own a plain ArrayBuffer.
export const bytesOf = (text: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(new TextEncoder().encode(text));

export function encode(frame: Frame): Uint8Array<ArrayBuffer> {
  const head = new TextEncoder().encode(JSON.stringify(frame.head));
  const bytes = new Uint8Array(4 + head.length + frame.body.length);
  new DataView(bytes.buffer).setUint32(0, head.length);
  bytes.set(head, 4);
  bytes.set(frame.body, 4 + head.length);

  return bytes;
}

export function decode(data: ArrayBuffer | Uint8Array): Frame {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))) as Head;

  return { head, body: bytes.slice(4 + length) };
}

export function messageFrame(socket: string, message: string | ArrayBuffer): Frame<SocketHead> {
  return typeof message === "string"
    ? { head: { socket, event: "text" }, body: bytesOf(message) }
    : { head: { socket, event: "binary" }, body: new Uint8Array(message) };
}

export function messageOf({ head, body }: Frame<SocketHead>): string | Uint8Array<ArrayBuffer> {
  return head.event === "text" ? new TextDecoder().decode(body) : body;
}
