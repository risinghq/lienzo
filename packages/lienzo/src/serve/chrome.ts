import type { Browser, BrowserContextOptions, Page } from "playwright-core";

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

// A page and how to look at it.
export type View = { url: string; options: BrowserContextOptions };

// Opens a page in a context of its own, which shares no storage with the one
// before it. `loaded` rejects when the page does not load.
function openTab({ url, options }: View) {
  clearTimeout(idle);
  tabs++;
  const opened = running().then((browser) => browser.newContext(options));
  let isCurrent = true;
  let closing: Promise<void> | undefined;

  async function closeOnce() {
    await opened.then((context) => context.close()).catch(() => {});
    tabs--;
    if (tabs === 0) idle = setTimeout(close, IDLE_MS).unref();
  }

  async function load(): Promise<Page> {
    const page = await (await opened).newPage();
    let greeted = Infinity;
    // A dev server speaks to its pages when a file they use changes.
    page.on("websocket", (socket) =>
      socket.on("framereceived", () => {
        if (performance.now() > greeted) isCurrent = false;
      }),
    );
    await page.goto(url, { waitUntil: "load" });
    greeted = performance.now() + GREETING_MS;

    return page;
  }

  return {
    loaded: load(),
    // Whether the page shows the files as they were when it loaded.
    isCurrent: () => isCurrent,
    close: () => (closing ??= closeOnce()),
  };
}

type Tab = ReturnType<typeof openTab>;

let ahead: { key: string; tab: Tab; late: ReturnType<typeof setTimeout> } | undefined;

const keyOf = ({ url, options }: View) => JSON.stringify([url, options]);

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
