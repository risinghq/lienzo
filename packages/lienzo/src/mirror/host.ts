import { openContext } from "../media/browser.ts";
import { observerScript } from "./script.ts";
import type { Delivery, Order } from "./transport.ts";

export type FrameKey = { path: string; width: number; height: number };

const KEY = /^(\d{1,5})x(\d{1,5}):(\/.*)$/;

export const keyOf = ({ width, height, path }: FrameKey) => `${width}x${height}:${path}`;

export function parseKey(key: string): FrameKey | undefined {
  const match = KEY.exec(key);

  return match ? { width: Number(match[1]), height: Number(match[2]), path: match[3]! } : undefined;
}

// The page of `site` a frame shows. A viewer names the path, and one such as
// `//10.0.0.1/` is another server's address, which this machine may reach and
// the viewer may not.
function pageOf(site: string, path: string): string {
  const url = new URL(path, site);
  if (url.origin !== new URL(site).origin) throw new Error(`${path} is not a page of ${site}`);

  return url.href;
}

type Options = {
  site: string;
  send: (delivery: Delivery) => void;
};

// A page being watched, in a context of its own.
type Watched = { opened: Promise<void>; close(): Promise<void> };

export class MirrorHost {
  readonly #watched = new Map<string, Watched>();

  constructor(private readonly options: Options) {}

  order(order: Order): void {
    if ("watch" in order) void this.#watch(order.watch);
    else void this.#unwatch(order.unwatch);
  }

  async close(): Promise<void> {
    await Promise.all([...this.#watched.keys()].map((key) => this.#unwatch(key)));
  }

  async #watch(key: string) {
    const frame = parseKey(key);
    if (!frame) return;

    // The page is recorded before anything is awaited, so two orders for one
    // frame leave one page.
    void this.#unwatch(key);
    const watched = this.#open(key, frame);
    this.#watched.set(key, watched);
    await watched.opened.catch(() => {
      if (this.#watched.get(key) === watched) void this.#unwatch(key);
    });
  }

  #open(key: string, { path, width, height }: FrameKey): Watched {
    const { opened, close } = openContext({ viewport: { width, height } });

    const show = async () => {
      const page = await (await opened).newPage();
      await page.exposeFunction("__lzEmit", (packet: string) => {
        // A replaced page may speak once more before it closes.
        if (this.#watched.get(key)?.close !== close) return;
        this.options.send({ frame: key, packet: JSON.parse(packet) });
      });
      await page.goto(pageOf(this.options.site, path), { waitUntil: "load" });
      await page.evaluate(await observerScript());
    };

    return { opened: show(), close };
  }

  async #unwatch(key: string) {
    const watched = this.#watched.get(key);
    this.#watched.delete(key);
    await watched?.close();
  }
}
