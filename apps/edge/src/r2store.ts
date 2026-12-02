import type { Manifest, Store } from "@risinghq/lienzo/capture/store";

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The capture store on an R2 bucket: PNGs under `blobs/<hash>.png` and one
// manifest per commit under `manifests/<commit>.json`.
export function r2Store(bucket: R2Bucket): Store {
  return {
    async putBlob(bytes) {
      const hash = await sha256(bytes);
      const key = `blobs/${hash}.png`;
      if (!(await bucket.head(key))) await bucket.put(key, bytes);

      return hash;
    },
    async getBlob(hash) {
      const object = await bucket.get(`blobs/${hash}.png`);

      return object ? new Uint8Array(await object.arrayBuffer()) : undefined;
    },
    async putManifest(manifest) {
      await bucket.put(`manifests/${manifest.commit}.json`, JSON.stringify(manifest));
    },
    async getManifest(commit) {
      const object = await bucket.get(`manifests/${commit}.json`);

      return object ? ((await object.json()) as Manifest) : undefined;
    },
  };
}
