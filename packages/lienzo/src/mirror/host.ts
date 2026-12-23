import type { Browser, Page } from "playwright-core";
import { launch } from "../capture/capture.ts";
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

export class MirrorHost {
  readonly #pages = new Map<string, Promise<Page>>();
  #browser: Promise<Browser> | undefined;

  constructor(private readonly options: Options) {}

  order(order: Order): void {
    if ("watch" in order) void this.#watch(order.watch);
    else void this.#unwatch(order.unwatch);
  }

  async close(): Promise<void> {
    await Promise.all([...this.#pages.keys()].map((key) => this.#unwatch(key)));
    await (await this.#browser)?.close();
    this.#browser = undefined;
  }

  async #watch(key: string) {
    const frame = parseKey(key);
    if (!frame) return;

    // The page is recorded before anything is awaited, so two orders for one
    // frame leave one page.
    const closed = this.#unwatch(key);
    const opened = closed.then(() => this.#open(key, frame));
    this.#pages.set(key, opened);
    await opened.catch(() => {
      if (this.#pages.get(key) === opened) this.#pages.delete(key);
    });
  }

  async #open(key: string, { path, width, height }: FrameKey): Promise<Page> {
    const address = pageOf(this.options.site, path);
    this.#browser ??= launch();
    const page = await (await this.#browser).newPage({ viewport: { width, height } });

    await page.exposeFunction("__lzEmit", (packet: string) => {
      this.options.send({ frame: key, packet: JSON.parse(packet) });
    });
    await page.goto(address, { waitUntil: "load" });
    await page.evaluate(await observerScript());

    return page;
  }

  async #unwatch(key: string) {
    const page = this.#pages.get(key);
    this.#pages.delete(key);
    await (await page?.catch(() => undefined))?.close();
  }
}
