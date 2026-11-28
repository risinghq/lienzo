import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Manifest, Store } from "./store.ts";

export { keyOf, type Manifest, type Store } from "./store.ts";

export const FOLDER = ".lienzo";

export function hashOf(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

// The store in a project's `.lienzo` folder.
export function diskStore(root: string): Store {
  return {
    putBlob: (bytes) => putBlob(root, bytes),
    async getBlob(hash) {
      const file = Bun.file(blobPath(root, hash));
      return (await file.exists()) ? await file.bytes() : undefined;
    },
    async putManifest(manifest) {
      await writeManifest(root, manifest);
    },
    getManifest: (commit) => readManifest(root, commit),
  };
}

export async function putBlob(root: string, bytes: Uint8Array): Promise<string> {
  const hash = hashOf(bytes);
  const file = path.join(root, FOLDER, "blobs", `${hash}.png`);

  if (!(await Bun.file(file).exists())) {
    await mkdir(path.dirname(file), { recursive: true });
    await Bun.write(file, bytes);
  }

  return hash;
}

export function blobPath(root: string, hash: string): string {
  return path.join(root, FOLDER, "blobs", `${hash}.png`);
}

export async function readManifest(root: string, commit: string): Promise<Manifest | undefined> {
  const file = Bun.file(manifestPath(root, commit));

  return (await file.exists()) ? ((await file.json()) as Manifest) : undefined;
}

export function manifestPath(root: string, commit: string): string {
  return path.join(root, FOLDER, "captures", `${commit}.json`);
}

export async function writeManifest(root: string, manifest: Manifest): Promise<string> {
  const file = manifestPath(root, manifest.commit);
  await mkdir(path.dirname(file), { recursive: true });
  await Bun.write(file, `${JSON.stringify(manifest, null, 2)}\n`);

  return file;
}
