import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const quoted = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;

export type HookedNode = { folder: string; remove(): Promise<void> };

// A folder with a `node` that loads the hook, to stand first on a script's
// PATH. `NODE_OPTIONS` alone is not enough: a script that sets its own drops
// the hook with the rest.
export async function hookedNode(hook: string): Promise<HookedNode> {
  const node = Bun.which("node");
  if (!node) throw new Error("Next runs under Node, and there is no `node` on the PATH");

  const folder = await mkdtemp(path.join(os.tmpdir(), "lienzo-node-"));
  const start = `#!/bin/sh\nexec ${quoted(node)} ${quoted(`--import=${hook}`)} "$@"\n`;
  await writeFile(path.join(folder, "node"), start, { mode: 0o755 });

  return { folder, remove: () => rm(folder, { recursive: true, force: true }) };
}
