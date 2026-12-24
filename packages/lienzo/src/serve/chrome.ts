import type { Browser, BrowserContextOptions, Page } from "playwright-core";

// How long Chrome stays open after a drawing. An agent looks, edits and looks
// again, and a start costs it more than the drawing does.
const IDLE_MS = 60_000;

let chrome: Promise<Browser> | undefined;
let drawings = 0;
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

// Draws in a page of its own, which shares no storage with the one before it.
export async function withPage<Drawn>(
  options: BrowserContextOptions,
  draw: (page: Page) => Promise<Drawn>,
): Promise<Drawn> {
  clearTimeout(idle);
  drawings++;
  try {
    const context = await (await running()).newContext(options);
    try {
      return await draw(await context.newPage());
    } finally {
      await context.close();
    }
  } finally {
    drawings--;
    if (drawings === 0) idle = setTimeout(close, IDLE_MS).unref();
  }
}
