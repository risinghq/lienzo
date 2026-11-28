import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

// A PNG that shows where two PNGs differ: red where a pixel does, the head
// faded elsewhere. Two sizes cannot be laid over each other, so a size change
// has no mask.
export function mask(before: Uint8Array, after: Uint8Array): Uint8Array | undefined {
  const a = PNG.sync.read(Buffer.from(before));
  const b = PNG.sync.read(Buffer.from(after));
  if (a.width !== b.width || a.height !== b.height) return undefined;

  const out = new PNG({ width: a.width, height: a.height });
  pixelmatch(a.data, b.data, out.data, a.width, a.height, { threshold: 0, includeAA: true });

  return PNG.sync.write(out);
}
