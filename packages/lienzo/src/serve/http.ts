import type { IncomingMessage, ServerResponse } from "node:http";
import { SCHEME } from "./env.ts";

// What a route throws when the body is not what it takes. The sender is told.
export class BadBody extends Error {}

// Reads a body larger than `limit` to its end all the same: the one who sends it
// hears no answer before that.
export async function bytesOf(
  request: IncomingMessage,
  limit = Infinity,
): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }

  return size <= limit ? Buffer.concat(chunks) : undefined;
}

async function jsonOf(request: IncomingMessage): Promise<unknown> {
  const text = String(await bytesOf(request));

  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new BadBody("the body is not JSON");
  }
}

export async function bodyOf(request: IncomingMessage): Promise<Record<string, unknown>> {
  const body = await jsonOf(request);
  if (typeof body !== "object" || body === null) throw new BadBody("the body is not an object");

  return body as Record<string, unknown>;
}

// `what` says what the list holds, for the sender of something else.
export async function listOf(request: IncomingMessage, what: string): Promise<unknown[]> {
  const body = await jsonOf(request);
  if (!Array.isArray(body)) throw new BadBody(`the body is a list of ${what}`);

  return body;
}

export const queryOf = (request: IncomingMessage) =>
  new URL(request.url!, "http://localhost").searchParams;

export function siteOf(request: IncomingMessage) {
  const isEncrypted = "encrypted" in request.socket && request.socket.encrypted === true;
  const scheme = isEncrypted || request.headers[SCHEME] === "https" ? "https" : "http";

  return `${scheme}://${request.headers.host}/`;
}

// Whether a page of another site sent the request. A browser lets any page post
// to a dev server on localhost, and a command writes source or starts an agent.
// It leaves out `sec-fetch-site` on plain http away from localhost, and a proxy
// in front of a hosted canvas changes the host, so each check covers the other.
export function isForeign({ headers }: IncomingMessage): boolean {
  const from = headers["sec-fetch-site"];
  if (from !== undefined) return from !== "same-origin" && from !== "none";

  return headers.origin !== undefined && !headers.origin.endsWith(`://${headers.host}`);
}

export const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });

export const status = (code: number, text?: string) => new Response(text ?? null, { status: code });

// What a person added, or lienzo drew. The browser must not guess that it is a
// page.
export const content = (blob: Blob, headers: Record<string, string> = {}) =>
  new Response(blob, {
    headers: { "content-type": blob.type, "x-content-type-options": "nosniff", ...headers },
  });

export async function send(response: ServerResponse, reply: Response) {
  // Read first, so that a file that cannot be read still gets its own answer.
  const body = Buffer.from(await reply.arrayBuffer());

  response.statusCode = reply.status;
  for (const [name, value] of reply.headers) response.setHeader(name, value);
  response.end(body);
}
