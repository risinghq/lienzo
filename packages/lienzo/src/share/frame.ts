// One message on the relay's websocket: a request a viewer made, or the
// response the developer's server gave. A message is the head's length as four
// big-endian bytes, the head as JSON, and the body's bytes.
export type Head =
  | { id: number; method: string; path: string; headers: [string, string][] }
  | { id: number; status: number; headers: [string, string][] };

export type Frame = { head: Head; body: Uint8Array<ArrayBuffer> };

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
