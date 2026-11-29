import { CHANNEL, type Call, type Methods, type Reply } from "../../../src/bridge/protocol.ts";
import { documents } from "./frames.ts";

type Waiting = {
  frame: string;
  method: keyof Methods;
  params: unknown;
  resolve: (result: never) => void;
  reject: (error: Error) => void;
};

const waiting = new Map<number, Waiting>();
let counter = 0;

export const originOf = (iframe: HTMLIFrameElement) =>
  iframe.src ? new URL(iframe.src).origin : location.origin;

function post(frame: string, call: Call) {
  const iframe = documents.get(frame);
  if (!iframe?.contentWindow) return;

  iframe.contentWindow.postMessage(call, originOf(iframe));
}

export function ask<K extends keyof Methods>(
  frame: string,
  method: K,
  params: Methods[K]["params"],
): Promise<Methods[K]["result"]> {
  return new Promise((resolve, reject) => {
    const id = ++counter;

    waiting.set(id, { frame, method, params, resolve, reject });
    post(frame, { channel: CHANNEL, id, method, params });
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
    call.reject(new Error("the frame is gone"));
  }
}
