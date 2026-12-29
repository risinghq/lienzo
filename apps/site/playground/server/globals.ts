// What lienzo's server uses of Bun and Node's globals, over the in-page files.
import { fnv } from "./hash.ts";
import * as files from "./files.ts";

const TYPES: Record<string, string> = {
  css: "text/css",
  json: "application/json",
  png: "image/png",
  webp: "image/webp",
  jpg: "image/jpeg",
  pdf: "application/pdf",
};

const typeOf = (file: string) => TYPES[file.split(".").at(-1)!] ?? "text/plain";

const fileAt = (file: string) => ({
  name: file,
  type: typeOf(file),
  exists: async () => files.has(file),
  text: async () => files.readText(file),
  json: async () => JSON.parse(files.readText(file)),
  bytes: async () => files.readBytes(file),
  arrayBuffer: async () => files.readBytes(file).slice().buffer,
});

type Writable = string | Blob | Uint8Array<ArrayBuffer> | ArrayBuffer;

async function write(file: string, content: Writable) {
  const bytes = await new Response(content).arrayBuffer();
  files.write(file, new Uint8Array(bytes));

  return bytes.byteLength;
}

// Latin-1 is the one encoding the server asks for: a character for each byte.
class Bytes extends Uint8Array<ArrayBuffer> {
  static override from(source: unknown): Bytes {
    if (typeof source !== "string") return new Bytes(source as ArrayBuffer);

    const bytes = new Bytes(new ArrayBuffer(source.length));
    for (let at = 0; at < source.length; at++) bytes[at] = source.charCodeAt(at);

    return bytes;
  }

  override toString() {
    return Array.from(this, (byte) => String.fromCharCode(byte)).join("");
  }
}

const Bun = {
  file: fileAt,
  write,
  hash: fnv,
  sleep: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
};

Object.assign(globalThis, { Bun, Buffer: Bytes, process: { env: {} } });
