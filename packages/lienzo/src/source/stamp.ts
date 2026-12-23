import path from "node:path";
import MagicString, { type SourceMap } from "magic-string";
import { ATTRIBUTE, USAGE, VUE_USAGE } from "../protocol.ts";
import type { Element, Language } from "./language.ts";
import { formatLocation, positionOf } from "./location.ts";
import { versionOf } from "./version.ts";

// Vue's own tags draw no component, or pass what they hold through.
const VUE_TAGS = /^(slot|template|component|keep-?alive|transition(-?group)?|teleport|suspense)$/i;

const isVueComponent = ({ name, host, attributes }: Element) =>
  !host && !VUE_TAGS.test(name) && !attributes.some((one) => /^:?(ref|is)$/.test(one.name));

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
// For Vue the mark is a `ref_key`. Vue reads that prop only beside a `ref`,
// keeps it on the component and never writes it to the page. A component with a
// `ref` gets one from the compiler, so it carries no mark.
//
// Returns nothing for a file with nothing to mark, and throws on a syntax
// error.
export function stamp(
  language: Language,
  file: string,
  source: string,
  { usages }: { usages?: "react" | "vue" } = {},
): Stamped | undefined {
  const marksUsage = (element: Element) =>
    usages === "react"
      ? !element.host && element.attributesEnd !== undefined
      : usages === "vue" && isVueComponent(element);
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
    } else if (usages === "vue") {
      out.appendLeft(nameEnd, ` ${VUE_USAGE}="${at}"`);
    } else {
      const mark = JSON.stringify([at, version]);
      out.appendLeft(attributesEnd!, ` {...{[Symbol.for("${USAGE}")]: ${mark}}}`);
    }
  }

  // Vite resolves a map's source beside the module, so it gets the bare name.
  const map = out.generateMap({ hires: true, source: path.basename(file), includeContent: true });

  return { code: out.toString(), map };
}
