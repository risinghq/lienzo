// Node's worker over the browser's: `Worker` for the page that starts one, and
// `parentPort` for the script that runs in it.
type Listener = (data: never) => void;

class NodeWorker {
  #worker: Worker;

  constructor(url: URL) {
    this.#worker = new Worker(url, { type: "module" });
  }

  on(name: "message" | "error", listener: Listener) {
    this.#worker.addEventListener(name, (event) =>
      listener((name === "message" ? (event as MessageEvent).data : event) as never),
    );
  }

  postMessage(data: unknown) {
    this.#worker.postMessage(data);
  }

  terminate() {
    this.#worker.terminate();
  }

  // A page ends when its tab does, whatever its workers do.
  ref() {}
  unref() {}
}

export { NodeWorker as Worker };

export const parentPort = {
  on: (_: "message", listener: Listener) =>
    addEventListener("message", ({ data }) => listener(data as never)),
  postMessage: (data: unknown) => (self as unknown as Worker).postMessage(data),
};
