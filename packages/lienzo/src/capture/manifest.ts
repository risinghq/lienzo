import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Manifest, Store } from "./store.ts";

export { keyOf, type Manifest, type Store } from "./store.ts";

export function hashOf(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

const blobPath = (folder: string, hash: string) => path.join(folder, "blobs", `${hash}.png`);

export function manifestPath(folder: string, commit: string): string {
  return path.join(folder, "captures", `${commit}.json`);
}

// A store in a folder: the PNGs by hash in `blobs`, the manifests by commit in
// `captures`.
export function diskStore(folder: string): Store {
  return {
    async putBlob(bytes) {
      const hash = hashOf(bytes);
      const file = blobPath(folder, hash);

      if (!(await Bun.file(file).exists())) {
        await mkdir(path.dirname(file), { recursive: true });
        await Bun.write(file, bytes);
      }

      return hash;
    },
    async getBlob(hash) {
      const file = Bun.file(blobPath(folder, hash));

      return (await file.exists()) ? await file.bytes() : undefined;
    },
    async putManifest(manifest) {
      const file = manifestPath(folder, manifest.commit);
      await mkdir(path.dirname(file), { recursive: true });
      await Bun.write(file, `${JSON.stringify(manifest, null, 2)}\n`);
    },
    async getManifest(commit) {
      const file = Bun.file(manifestPath(folder, commit));

      return (await file.exists()) ? ((await file.json()) as Manifest) : undefined;
    },
  };
}
