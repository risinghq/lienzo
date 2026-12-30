// What a file holds: its bytes, and the text that commands work on. UTF-8 text
// is itself. For any other file, such as a PDF, `bytes` has the text hold one
// character per byte.
import { rm } from "node:fs/promises";

export async function bytesAt(file: string): Promise<Uint8Array | undefined> {
  const source = Bun.file(file);

  return (await source.exists()) ? new Uint8Array(await source.arrayBuffer()) : undefined;
}

export async function contentAt(file: string): Promise<string | undefined> {
  const source = Bun.file(file);

  return (await source.exists()) ? source.text() : undefined;
}

export async function putBytes(file: string, content: Uint8Array | undefined) {
  if (content === undefined) await rm(file, { force: true });
  else await Bun.write(file, content as Uint8Array<ArrayBuffer>);
}

export const bytesOf = (text: string, bytes?: boolean): Uint8Array =>
  bytes ? new Uint8Array(Buffer.from(text, "latin1")) : new TextEncoder().encode(text);

// The text as git's output and a plain read of the file give it.
export const textOf = (content: Uint8Array): string => new TextDecoder().decode(content);

// Whether a plain read of the content loses none of it. One that starts with a
// byte order mark loses that.
export function isText(content: Uint8Array): boolean {
  const back = bytesOf(textOf(content));

  return back.length === content.length && back.every((byte, at) => byte === content[at]);
}
