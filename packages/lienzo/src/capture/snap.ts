import path from "node:path";
import type { Project } from "../project/project.ts";
import { loadConfig } from "../project/settings.ts";
import { stateFolder } from "../project/state.ts";
import { build } from "../serve/build.ts";
import { launch, rendererOf } from "./browser.ts";
import { capture, type Frame, type Shot } from "./capture.ts";
import { commitOf } from "./refs.ts";
import { diskStore, hashOf, keyOf, type Manifest, type Store } from "./manifest.ts";
import { serveBuild } from "./serve.ts";

export type Snapped = { ok: true; manifest: Manifest } | { ok: false; reason: string };

// Builds the project, captures every frame twice and requires the two captures
// to match byte for byte. A frame that differs from itself would make every
// comparison against it noise, so the run fails and names it.
export async function snap(
  project: Project,
  store: Store = diskStore(stateFolder(project.root)),
): Promise<Snapped> {
  const { output, frames } = await loadConfig(project.root);

  const code = await build(project);
  if (code !== 0) return { ok: false, reason: `the build exited ${code}` };

  const served = serveBuild(path.resolve(project.root, output));
  const browser = await launch();
  try {
    let first: Shot[];
    let second: Shot[];
    try {
      first = await capture(browser, served.origin, frames satisfies Frame[]);
      second = await capture(browser, served.origin, frames);
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }

    const unstable = frames.filter(
      (_, index) => hashOf(first[index]!.png) !== hashOf(second[index]!.png),
    );
    if (unstable.length > 0) {
      return { ok: false, reason: `not deterministic: ${unstable.map(keyOf).join(", ")}` };
    }

    const entries = await Promise.all(
      frames.map(async (frame, index) => {
        const shot = first[index]!;
        return [keyOf(frame), { png: await store.putBlob(shot.png), files: shot.files }] as const;
      }),
    );
    const manifest: Manifest = {
      commit: await commitOf(project.root),
      renderer: await rendererOf(browser),
      frames: Object.fromEntries(entries),
    };

    await store.putManifest(manifest);

    return { ok: true, manifest };
  } finally {
    await browser.close();
    served.close();
  }
}
