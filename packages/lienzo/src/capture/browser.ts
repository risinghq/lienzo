import os from "node:os";
import { chromium, type Browser } from "playwright-core";

// The browser every capture runs in. It rasterizes in software: Chrome's GPU
// raster moves an antialiased edge by one level between two loads of the same
// page, which fails a determinism check for no change a person made.
export function launch(): Promise<Browser> {
  return chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader"],
  });
}

export async function rendererOf(browser: Browser): Promise<string> {
  return `chrome-${browser.version()}/${os.platform()}-${os.arch()}`;
}
