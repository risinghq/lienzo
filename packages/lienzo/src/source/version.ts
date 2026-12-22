import { createHash } from "node:crypto";

// Names the text a location was read from, so a later reader can tell that the
// file has changed since.
export const versionOf = (source: string) =>
  createHash("sha1").update(source).digest("hex").slice(0, 8);
