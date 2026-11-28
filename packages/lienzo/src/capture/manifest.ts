import { mkdir } from "node:fs/promises";
import path from "node:path";

// What `snap` records about one commit: for each frame, the hash of its PNG
// and the source files whose stamps the page shows.
export type Manifest = {
  // The commit captured, or "working" when the tree held uncommitted changes.
  // A working capture is never a baseline.
  commit: string;

  // The browser and system that drew it. PNGs of two renderers are not compared.
  renderer: string;

  // Frames by `<id>@<width>x<height>`.
  frames: Record<string, { png: string; files: string[] }>;
};

export const FOLDER = ".lienzo";

export function keyOf(frame: { id: string; width: number; height: number }): string {
  return `${frame.id}@${frame.width}x${frame.height}`;
}

export function hashOf(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

// PNGs by the hash of their bytes, in a folder. The one place `snap` writes
// them, so another store replaces this one.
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
