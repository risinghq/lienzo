import type { Browser, BrowserContext, BrowserContextOptions, Page } from "playwright-core";
import { nameOfState, stateNamed } from "../protocol.ts";

// How long Chrome stays open after a drawing. An agent looks, edits and looks
// again, and a start costs it more than the drawing does.
const IDLE_MS = 60_000;

// How long a page opened ahead waits for its drawing: as long as a person may
// take to write a note.
const AHEAD_MS = 120_000;

// How long after its load a page may still hear its dev server's greeting.
const GREETING_MS = 200;

let chrome: Promise<Browser> | undefined;
let tabs = 0;
let idle: ReturnType<typeof setTimeout> | undefined;

// The server that draws answers its own signals. Chrome ends with the process.
const SIGNALS = { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false };

async function start(): Promise<Browser> {
  // Loaded here, since every command that does not draw would pay for it.
  const { chromium } = await import("playwright-core");

  return chromium.launch({ channel: "chrome", ...SIGNALS });
}

// The open Chrome, or a new one when there is none or it has died.
function running(): Promise<Browser> {
  if (chrome) return chrome;

  const starting = start();
  const forget = () => {
    if (chrome === starting) chrome = undefined;
  };
  starting.then((browser) => browser.once("disconnected", forget), forget);

  return (chrome = starting);
}

function close() {
  const closing = chrome;
  chrome = undefined;
  void closing?.then((browser) => browser.close()).catch(() => {});
}

// A context of the open Chrome, which stays open until the last one closes and
// for a while after.
function openContext(options: BrowserContextOptions) {
  clearTimeout(idle);
  tabs++;
  // It draws only the developer's own site, whose certificate may be self-signed.
  const opened = running().then((browser) =>
    browser.newContext({ ...options, ignoreHTTPSErrors: true }),
  );
  let closing: Promise<void> | undefined;

  async function closeOnce() {
    await opened.then((context) => context.close()).catch(() => {});
    tabs--;
    if (tabs === 0) idle = setTimeout(close, IDLE_MS).unref();
  }

  return { opened, close: () => (closing ??= closeOnce()) };
}

// What makes a site know a person: the cookies as their browser sends them, and
// what its pages keep in the browser.
export type SignedIn = { cookies: string; storage: Record<string, string> };

// How long one page of a shared context may take to load and be drawn.
const SHARED_PAGE_MS = 30_000;

// How many tabs of a shared context wait for another page of their size. Each
// still runs the page it drew.
const MOST_FREE = 4;

type Size = { width: number; height: number };

// A context for many pages of one site, which share what the browser cached and
// load in less time for it. The site knows them as the person.
export async function sharedContext(site: string, { cookies, storage }: SignedIn) {
  const localStorage = Object.entries(storage).map(([name, value]) => ({ name, value }));
  const origins = [{ origin: new URL(site).origin, localStorage }];
  const { opened, close } = openContext({ storageState: { cookies: [], origins } });

  let context: BrowserContext;
  try {
    context = await opened;
  } catch (error) {
    await close();
    throw error;
  }

  for (const cookie of cookies.split(/;\s*/)) {
    const at = cookie.indexOf("=");
    if (at < 1) continue;
    const named = { name: cookie.slice(0, at), value: cookie.slice(at + 1), url: site };
    // Chrome refuses some, such as a `__Secure-` one on plain http.
    await context.addCookies([named]).catch(() => {});
  }

  // A tab that drew one page draws the next in about two thirds of the time a
  // new tab takes: its process has started and knows the site's scripts. It keeps
  // its size, since Chrome can draw a tab that grew as tiles of what it held.
  const free: Page[] = [];

  async function open({ width, height }: Size): Promise<Page> {
    const at = free.findIndex((page) => {
      const size = page.viewportSize();
      return size?.width === width && size.height === height;
    });
    if (at >= 0) return free.splice(at, 1)[0]!;

    const page = await context.newPage();
    await page.setViewportSize({ width, height });

    return page;
  }

  function keep(page: Page) {
    free.push(page);
    if (free.length > MOST_FREE) void free.shift()!.close();
  }

  async function withPage<Drawn>(size: Size, draw: (page: Page) => Promise<Drawn>): Promise<Drawn> {
    const page = await open(size);
    const drop = () => page.close().catch(() => {});
    const late = setTimeout(() => void drop(), SHARED_PAGE_MS);

    try {
      const drawn = await draw(page);
      // The next page must open as it would in a tab of its own.
      await page.evaluate(() => sessionStorage.clear()).then(() => keep(page), drop);

      return drawn;
    } catch (error) {
      await drop();
      throw error;
    } finally {
      clearTimeout(late);
    }
  }

  return { withPage, close, isOpen: () => context.browser()?.isConnected() === true };
}

export type Shared = Awaited<ReturnType<typeof sharedContext>>;

// Has the pages this tab opens find this name on their window before any script
// of theirs runs, until it is disposed of. A tab keeps the last name it had. A
// page writes how far its flow got into the name, so one that already carries
// this `run` is left alone.
export function nameWindow(page: Page, name: string) {
  const run = crypto.randomUUID();
  const state = stateNamed(name);
  const given = state ? nameOfState({ ...state, run }) : name;

  return page.addInitScript(
    (named) => {
      const isNamed = window.name.includes(named.run);
      if (window === window.top && !isNamed) window.name = named.given;
    },
    { given, run },
  );
}

// A page and how to look at it. `name` is its window's.
export type View = { url: string; name?: string; options: BrowserContextOptions };

// Opens a page in a context of its own, which shares no storage with the one
// before it. `loaded` rejects when the page does not load.
function openTab({ url, name, options }: View) {
  const { opened, close } = openContext(options);
  let isCurrent = true;

  async function load(): Promise<Page> {
    const page = await (await opened).newPage();
    let greeted = Infinity;
    // A dev server speaks to its pages when a file they use changes.
    page.on("websocket", (socket) =>
      socket.on("framereceived", () => {
        if (performance.now() > greeted) isCurrent = false;
      }),
    );
    if (name) await nameWindow(page, name);
    await page.goto(url, { waitUntil: "load" });
    greeted = performance.now() + GREETING_MS;

    return page;
  }

  return {
    loaded: load(),
    // Whether the page shows the files as they were when it loaded.
    isCurrent: () => isCurrent,
    close,
  };
}

type Tab = ReturnType<typeof openTab>;

let ahead: { key: string; tab: Tab; late: ReturnType<typeof setTimeout> } | undefined;

const keyOf = ({ url, name, options }: View) => JSON.stringify([url, name, options]);

function dropAhead() {
  if (!ahead) return;
  clearTimeout(ahead.late);
  void ahead.tab.close();
  ahead = undefined;
}

// Opens a page that is about to be drawn, so that its drawing need not wait for
// it to load. One waits at a time.
export function openAhead(view: View) {
  const key = keyOf(view);
  if (ahead?.key === key && ahead.tab.isCurrent()) return;

  dropAhead();
  const tab = openTab(view);
  ahead = { key, tab, late: setTimeout(dropAhead, AHEAD_MS).unref() };
  // Its drawing then loads the page itself, and reports what went wrong.
  tab.loaded.catch(() => {
    if (ahead?.tab === tab) dropAhead();
  });
}

function takeAhead(view: View): Tab | undefined {
  if (ahead?.key !== keyOf(view) || !ahead.tab.isCurrent()) return undefined;

  const { tab, late } = ahead;
  clearTimeout(late);
  ahead = undefined;

  return tab;
}

type Terms = {
  // Draws in the page opened ahead, if there is one. Not for a drawing of what
  // someone just wrote: a dev server does not speak of every file.
  mayBeAhead?: boolean;
  // How long the load and the drawing may take in all.
  limit?: number;
};

// Draws in a page once it has loaded.
export async function withPage<Drawn>(
  view: View,
  draw: (page: Page) => Promise<Drawn>,
  { mayBeAhead = false, limit }: Terms = {},
): Promise<Drawn> {
  const tab = (mayBeAhead && takeAhead(view)) || openTab(view);
  const late = limit === undefined ? undefined : setTimeout(() => void tab.close(), limit);
  try {
    return await draw(await tab.loaded);
  } finally {
    clearTimeout(late);
    await tab.close();
  }
}
