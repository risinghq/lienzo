import { sha1 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

const hashes = { sha1, sha256 };

export function createHash(name: keyof typeof hashes) {
  const hash = hashes[name].create();

  return {
    update(content: string | Uint8Array) {
      hash.update(typeof content === "string" ? utf8ToBytes(content) : content);
      return this;
    },
    digest: (_: "hex") => bytesToHex(hash.digest()),
  };
}
