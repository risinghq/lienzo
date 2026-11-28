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

export function keyOf(frame: { id: string; width: number; height: number }): string {
  return `${frame.id}@${frame.width}x${frame.height}`;
}

// Where captures live: PNGs by the SHA-256 of their bytes, in hex, and one
// manifest per commit. `snap` and `review` reach captures only through it, so
// a hosted store replaces the folder without either changing. This file has no
// imports, so a Worker can load it.
export interface Store {
  putBlob(bytes: Uint8Array): Promise<string>;
  getBlob(hash: string): Promise<Uint8Array | undefined>;
  putManifest(manifest: Manifest): Promise<void>;
  getManifest(commit: string): Promise<Manifest | undefined>;
}
