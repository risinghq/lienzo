import { createSignal } from "solid-js";
import type { Problem, Seen } from "../../../../src/protocol.ts";
import { sendSeen } from "../../api.ts";
import { source } from "./source.ts";

// What a canvas sees goes in one request at a time, in the order it saw it: a
// page that loads again ends the problems told before that.
const GATHER_MS = 300;
const MOST_WAITING = 100;

const [problems, setProblems] = createSignal<Problem[]>([]);
export { problems, setProblems };

let waiting: Seen[] = [];
let sending: Promise<void> | undefined;

async function sendWaiting() {
  while (waiting.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, GATHER_MS));
    const seen = waiting;
    waiting = [];
    await sendSeen(seen);
  }
}

// A viewer changes nothing on the server.
export function saw(seen: Seen) {
  if (source !== "live" || waiting.length >= MOST_WAITING) return;

  waiting.push(seen);
  sending ??= sendWaiting().finally(() => (sending = undefined));
}

export function canvasFailed(why: unknown) {
  const text = why instanceof Error ? (why.stack ?? String(why)) : String(why);
  saw({ problem: { from: "canvas", text } });
}

export function hearFailures() {
  window.addEventListener("error", ({ error, message }) => canvasFailed(error ?? message));
  window.addEventListener("unhandledrejection", ({ reason }) => canvasFailed(reason));
}
