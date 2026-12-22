import path from "node:path";
import MagicString, { type SourceMap } from "magic-string";
import { ATTRIBUTE, USAGE } from "../protocol.ts";
import type { Element, Language } from "./language.ts";
import { formatLocation, positionOf } from "./location.ts";
import { versionOf } from "./version.ts";

export type Stamped = { code: string; map: SourceMap };

// Marks each element the browser draws with the location of its tag, so a node
// on the page leads back to the source that made it.
//
// A component gets no attribute, since it may pass an unknown prop on to the
// page. With `usages`, for React, its tag carries the location and the file's
// version under a symbol, which React keeps on the component and never writes
// to the page. It goes last: a spread before it may carry the mark of the
// component around, and React needs `key` before a spread.
//
// Returns nothing for a file with nothing to mark, and throws on a syntax
// error.
export function stamp(
  language: Language,
  file: string,
  source: string,
  { usages = false } = {},
): Stamped | undefined {
  const marksUsage = ({ host, attributesEnd }: Element) =>
    usages && !host && attributesEnd !== undefined;
  const marked = language
    .elements(file, source)
    .filter((element) => element.host || marksUsage(element));
  if (marked.length === 0) return undefined;

  const out = new MagicString(source);
  const version = versionOf(source);

  for (const { host, start, nameEnd, attributesEnd } of marked) {
    const at = formatLocation({ file, ...positionOf(source, start) });

    if (host) {
      out.appendLeft(nameEnd, ` ${ATTRIBUTE}="${at}"`);
    } else {
      const mark = JSON.stringify([at, version]);
      out.appendLeft(attributesEnd!, ` {...{[Symbol.for("${USAGE}")]: ${mark}}}`);
    }
  }

  // Vite resolves a map's source beside the module, so it gets the bare name.
  const map = out.generateMap({ hires: true, source: path.basename(file), includeContent: true });

  return { code: out.toString(), map };
}
