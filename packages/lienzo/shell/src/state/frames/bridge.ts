import { untrack } from "solid-js";
import { CHANNEL, type Call, type Methods, type Reply } from "../../../../src/bridge/protocol.ts";
import { wake } from "../lib/awaited.ts";
import { documents, frames } from "./frames.ts";
import { isReady } from "./ready.ts";

type Waiting = {
  frame: string;
  method: keyof Methods;
  params: unknown;
  resolve: (result: never) => void;
  reject: (error: Error) => void;
};

const waiting = new Map<number, Waiting>();
let counter = 0;

const gone = () => new Error("the frame is gone");

export const originOf = (iframe: HTMLIFrameElement) =>
  iframe.src ? new URL(iframe.src).origin : location.origin;

function post(frame: string, call: Call) {
  const iframe = documents.get(frame);
  if (!iframe?.contentWindow) return;

  iframe.contentWindow.postMessage(call, originOf(iframe));
}

// Rejects when the page cannot answer. A question that cannot be posted throws
// here instead, so a caller that lives without the answer does not hide it.
export function ask<K extends keyof Methods>(
  frame: string,
  method: K,
  params: Methods[K]["params"],
): Promise<Methods[K]["result"]> {
  if (!untrack(() => frames.some((one) => one.id === frame))) return Promise.reject(gone());

  const id = ++counter;
  // A page that has drawn nothing yet is asked once it has.
  if (untrack(() => isReady(frame))) post(frame, { channel: CHANNEL, id, method, params });
  else wake(frame);

  return new Promise((resolve, reject) => {
    waiting.set(id, { frame, method, params, resolve, reject });
  });
}

export function tell<K extends keyof Methods>(
  frame: string,
  method: K,
  params: Methods[K]["params"],
) {
  post(frame, { channel: CHANNEL, id: ++counter, method, params });
}

export function askAgain(frame: string) {
  for (const [id, call] of waiting) {
    if (call.frame === frame) {
      post(frame, { channel: CHANNEL, id, method: call.method, params: call.params });
    }
  }
}

export function answer(reply: Reply) {
  const call = waiting.get(reply.id);
  if (!call) return;

  waiting.delete(reply.id);
  if (reply.error !== undefined) call.reject(new Error(reply.error));
  else call.resolve(reply.result as never);
}

export function abandon(frame: string) {
  for (const [id, call] of waiting) {
    if (call.frame !== frame) continue;

    waiting.delete(id);
    call.reject(gone());
  }
}
