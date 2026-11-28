import path from "node:path";
import { chromium } from "playwright-core";
import { loadConfig } from "../project/config.ts";
import type { Project } from "../project/project.ts";
import { build } from "../serve/build.ts";
import { capture, rendererOf, type Frame } from "./capture.ts";
import { commitOf } from "./refs.ts";
import { hashOf, keyOf, putBlob, writeManifest, type Manifest } from "./manifest.ts";
import { serveBuild } from "./serve.ts";

export type Snapped =
  | { ok: true; manifest: Manifest; file: string }
  | { ok: false; reason: string };

// Builds the project, captures every frame twice and requires the two captures
// to match byte for byte. A frame that differs from itself would make every
// comparison against it noise, so the run fails and names it.
export async function snap(project: Project): Promise<Snapped> {
  const { output, frames } = await loadConfig(project.root);

  const code = await build(project);
  if (code !== 0) return { ok: false, reason: `the build exited ${code}` };

  const served = serveBuild(path.resolve(project.root, output));
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const first = await capture(browser, served.origin, frames satisfies Frame[]);
    const second = await capture(browser, served.origin, frames);

    const unstable = frames.filter(
      (_, index) => hashOf(first[index]!.png) !== hashOf(second[index]!.png),
    );
    if (unstable.length > 0) {
      return { ok: false, reason: `not deterministic: ${unstable.map(keyOf).join(", ")}` };
    }

    const entries = await Promise.all(
      frames.map(async (frame, index) => {
        const shot = first[index]!;
        return [
          keyOf(frame),
          { png: await putBlob(project.root, shot.png), files: shot.files },
        ] as const;
      }),
    );
    const manifest: Manifest = {
      commit: await commitOf(project.root),
      renderer: await rendererOf(browser),
      frames: Object.fromEntries(entries),
    };

    return { ok: true, manifest, file: await writeManifest(project.root, manifest) };
  } finally {
    await browser.close();
    served.close();
  }
}
