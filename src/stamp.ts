import MagicString from "magic-string";
import { elements, positionOf } from "./jsx.ts";
import { formatLocation } from "./location.ts";
import { ATTRIBUTE } from "./protocol.ts";

// Marks each DOM element with the location of its tag, so a node on the page
// leads back to the source that made it. Components are not marked: they may
// not pass an unknown prop on.
export function stamp(file: string, source: string) {
  const hosts = elements(file, source).filter((element) => element.host);
  if (hosts.length === 0) return undefined;
  const out = new MagicString(source);
  for (const host of hosts) {
    const at = formatLocation({ file, ...positionOf(source, host.start) });
    out.appendLeft(host.nameEnd, ` ${ATTRIBUTE}="${at}"`);
  }
  return { code: out.toString(), map: out.generateMap({ hires: true, source: file }) };
}
