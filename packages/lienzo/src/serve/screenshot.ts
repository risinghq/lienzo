import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FrameData } from "../protocol.ts";

// Draws a frame's page in headless Chrome at the frame's size and writes it as
// a PNG in the system's temporary directory. The page is drawn as it loads, at
// the top, not as the canvas has scrolled it.
export async function screenshot(frame: FrameData): Promise<string> {
  const folder = path.join(os.tmpdir(), "lienzo", "screenshots");
  const file = path.join(folder, `${frame.id}-${Date.now()}.png`);
  await mkdir(folder, { recursive: true });

  // Loaded here, since every command that does not draw would pay for it.
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: frame.width, height: frame.height } });
    await page.goto(frame.url, { waitUntil: "load" });
    await page.screenshot({ path: file });
  } finally {
    await browser.close();
  }

  return file;
}
