import { chromium } from "playwright-core";
import { capture, type Frame } from "./capture.ts";
import { hashOf } from "./manifest.ts";

// Plays a frame on a page that is served, twice, in fresh pages. A flow is
// worth saving when it finds every target and leaves the same pixels each
// time, which is what `snap` will later ask of it.
export async function replay(
  origin: string,
  frame: Frame,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const browser = await chromium.launch({ channel: "chrome" });

  try {
    const first = await capture(browser, origin, [frame]);
    const second = await capture(browser, origin, [frame]);

    return hashOf(first[0]!.png) === hashOf(second[0]!.png)
      ? { ok: true }
      : { ok: false, reason: `"${frame.id}" does not draw the same twice` };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  } finally {
    await browser.close();
  }
}
