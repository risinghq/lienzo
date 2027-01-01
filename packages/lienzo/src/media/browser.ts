import type { Browser, BrowserContextOptions } from "playwright-core";

// How long Chrome stays open after its last context closes. An agent looks,
// edits and looks again, and a start costs it more than the drawing does.
const IDLE_MS = 60_000;

// The server that draws answers its own signals. Chrome ends with the process.
const SIGNALS = { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false };

let chrome: Promise<Browser> | undefined;
let contexts = 0;
let idle: ReturnType<typeof setTimeout> | undefined;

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

// A context of the process's one Chrome, which stays open until the last
// context closes and for a while after.
export function openContext(options: BrowserContextOptions) {
  clearTimeout(idle);
  contexts++;
  // It shows only the developer's own site, whose certificate may be self-signed.
  const opened = running().then((browser) =>
    browser.newContext({ ...options, ignoreHTTPSErrors: true }),
  );
  let closing: Promise<void> | undefined;

  async function closeOnce() {
    await opened.then((context) => context.close()).catch(() => {});
    contexts--;
    if (contexts === 0) idle = setTimeout(close, IDLE_MS).unref();
  }

  return { opened, close: () => (closing ??= closeOnce()) };
}
