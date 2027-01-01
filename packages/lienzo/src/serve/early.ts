import type http from "node:http";
import { BASE, BRIDGE, EARLY, INLINE } from "../protocol.ts";

const TAG = `<script src="${BRIDGE}" ${EARLY}></script>`;

// How much of a page to look through for its head.
const MOST_READ = 64_000;

type Send = (...args: unknown[]) => unknown;

const isDocument = ({ headers }: http.IncomingMessage) =>
  headers["sec-fetch-dest"] === "document" || headers["sec-fetch-dest"] === "iframe";

const isHtml = (response: http.ServerResponse) =>
  String(response.getHeader("content-type")).startsWith("text/html");

// Puts the bridge first in the head of a page that a server draws, so that it
// runs before the page's own scripts, as it does in a page that goes through
// Vite's `transformIndexHtml`. The canvas adds it to a page without one, but only
// once the page has loaded.
export function addBridge(request: http.IncomingMessage, response: http.ServerResponse) {
  if (!isDocument(request) || request.url?.startsWith(BASE)) return;

  // The server answers uncompressed, so that the head can be found.
  delete request.headers["accept-encoding"];

  const writeHead = response.writeHead.bind(response) as Send;
  const write = response.write.bind(response) as Send;
  const end = response.end.bind(response) as Send;
  let read = 0;
  let isDone = false;

  // Headers can go out before any of the page, so its length is dropped here.
  function withoutLength(...args: unknown[]) {
    const last = args.at(-1);
    if (Array.isArray(last)) isDone = true;
    else if (typeof last === "object" && last !== null) {
      for (const [name, value] of Object.entries(last)) {
        if (value !== undefined) response.setHeader(name, value as string);
      }
      args.pop();
    }
    if (!isDone && isHtml(response)) response.removeHeader("content-length");

    return writeHead(...args);
  }

  function withBridge(chunk: unknown): unknown {
    if (isDone || (typeof chunk !== "string" && !(chunk instanceof Uint8Array))) return chunk;
    if (!isHtml(response)) {
      isDone = true;
      return chunk;
    }

    // One byte a character, so that a letter cut between two chunks is kept.
    const page = Buffer.from(chunk as string).toString("latin1");
    const head = /<head(\s[^>]*)?>/i.exec(page);
    read += page.length;
    isDone = head !== null || read > MOST_READ;
    if (!head || page.includes(INLINE)) return chunk;

    const at = head.index + head[0].length;

    return Buffer.from(page.slice(0, at) + TAG + page.slice(at), "latin1");
  }

  response.writeHead = withoutLength as typeof response.writeHead;
  response.write = ((chunk: unknown, ...rest: unknown[]) =>
    write(withBridge(chunk), ...rest)) as typeof response.write;
  response.end = ((chunk?: unknown, ...rest: unknown[]) =>
    end(withBridge(chunk), ...rest)) as typeof response.end;
}
