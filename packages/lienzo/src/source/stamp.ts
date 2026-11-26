import path from "node:path";
import MagicString, { type SourceMap } from "magic-string";
import { ATTRIBUTE } from "../protocol.ts";
import type { Language } from "./language.ts";
import { formatLocation, positionOf } from "./location.ts";

export type Stamped = { code: string; map: SourceMap };

// Marks each element the browser draws with the location of its tag, so a node
// on the page leads back to the source that made it. Components are not
// marked: they may not pass an unknown prop on. Returns nothing for a file with
// no such element, and throws on a syntax error.
export function stamp(language: Language, file: string, source: string): Stamped | undefined {
  const hosts = language.elements(file, source).filter((element) => element.host);
  if (hosts.length === 0) return undefined;

  const out = new MagicString(source);

  for (const host of hosts) {
    const at = formatLocation({ file, ...positionOf(source, host.start) });
    out.appendLeft(host.nameEnd, ` ${ATTRIBUTE}="${at}"`);
  }

  // Vite resolves a map's source beside the module, so it gets the bare name.
  const map = out.generateMap({ hires: true, source: path.basename(file), includeContent: true });

  return { code: out.toString(), map };
}
