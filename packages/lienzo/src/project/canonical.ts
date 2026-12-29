import { Worker } from "node:worker_threads";

export type Stylesheet = { source: string; base: string };
export type Asked = { id: number; candidate: string };
export type Answered = { id: number; canonical: string };

// The worker's first message, once it has its index.
export type Indexed = { indexed: true };

export type Canonicalizer = {
  // Starts indexing, so the first `canonical` finds it done.
  warm: () => void;

  // The name Tailwind prefers for a class: `[padding:16px]` is `p-4`.
  canonical: (candidate: string) => Promise<string>;

  // Ends the worker once it has answered what it was asked.
  close: () => void;
};

type Waiting = { resolve: (canonical: string) => void; reject: (reason: Error) => void };

// Tailwind indexes every utility on its first canonicalization, which holds a
// thread for seconds. A worker does it, so the dev server keeps answering.
export function canonicalizer(stylesheet: Stylesheet, onIndexed = () => {}): Canonicalizer {
  const waiting = new Map<number, Waiting>();
  let worker: Worker | undefined;
  let asked = 0;
  let closed = false;

  function started(): Worker {
    if (worker) return worker;

    const next = new Worker(new URL("./canonical.worker.ts", import.meta.url));
    next.unref();
    next.on("message", (message: Answered | Indexed) => {
      if ("indexed" in message) return onIndexed();

      waiting.get(message.id)?.resolve(message.canonical);
      waiting.delete(message.id);
      settle();
    });
    next.on("error", (error: Error) => {
      for (const { reject } of waiting.values()) reject(error);
      waiting.clear();
      end();
    });
    next.postMessage(stylesheet);
    worker = next;

    return next;
  }

  function end() {
    void worker?.terminate();
    worker = undefined;
  }

  function settle() {
    if (waiting.size > 0) return;
    if (closed) end();
    else worker?.unref();
  }

  return {
    warm: () => void started(),

    canonical(candidate) {
      const target = started();
      const id = ++asked;

      // An idle worker does not hold a command-line run open; an asked one must.
      target.ref();

      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        target.postMessage({ id, candidate } satisfies Asked);
      });
    },

    close() {
      closed = true;
      settle();
    },
  };
}
