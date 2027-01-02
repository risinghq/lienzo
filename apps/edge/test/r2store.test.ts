import { afterAll, expect, test } from "bun:test";
import { getPlatformProxy } from "wrangler";
import { createHash } from "node:crypto";
import { r2Store } from "../src/records/r2store.ts";

const platform = await getPlatformProxy<{ CAPTURES: R2Bucket }>({ persist: false });
afterAll(() => platform.dispose());

test("the R2 store files a PNG under the hash the disk store gives, and returns what it was given", async () => {
  const store = r2Store(platform.env.CAPTURES);
  const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const manifest = {
    commit: "abc",
    renderer: "chrome-1",
    frames: { "x@1x1": { png: "", files: [] } },
  };

  const hash = await store.putBlob(bytes);
  await store.putManifest(manifest);

  expect(hash).toBe(createHash("sha256").update(bytes).digest("hex"));
  expect(await store.getBlob(hash)).toEqual(bytes);
  expect(await store.getManifest("abc")).toEqual(manifest);
  expect(await store.getBlob("0".repeat(64))).toBeUndefined();
  expect(await store.getManifest("missing")).toBeUndefined();
});
