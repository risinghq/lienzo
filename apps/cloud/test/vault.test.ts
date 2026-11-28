import { expect, test } from "bun:test";
import { mkdtemp, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Vault } from "../src/vault.ts";

const keyOf = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");

test("values outlive the vault, sealed on disk, and open only with their key", async () => {
  const file = path.join(await mkdtemp(path.join(os.tmpdir(), "lienzo-vault-")), "values.json");
  const key = keyOf();
  const vault = await Vault.open(file, key);
  await Promise.all([
    vault.set("acme/site:shop", { SHOP_KEY: "sk-1", MAP_KEY: "mk-1" }),
    vault.set("acme/site:shop", { SHOP_KEY: "sk-2" }),
    vault.set("acme/other:", { SHOP_KEY: "other" }),
  ]);

  const reopened = await Vault.open(file, key);
  expect(reopened.get("acme/site:shop")).toEqual({ SHOP_KEY: "sk-2", MAP_KEY: "mk-1" });
  expect(reopened.get("acme/other:")).toEqual({ SHOP_KEY: "other" });
  expect(reopened.get("acme/none:")).toEqual({});

  const text = await Bun.file(file).text();
  for (const plain of ["sk-2", "mk-1", "SHOP_KEY", "acme"]) expect(text).not.toContain(plain);
  expect((await stat(file)).mode & 0o777).toBe(0o600);

  await expect(Vault.open(file, keyOf())).rejects.toThrow("does not open with LIENZO_CLOUD_KEY");
  await expect(Vault.open(file, "c2hvcnQ=")).rejects.toThrow("must be 32 bytes");
});
