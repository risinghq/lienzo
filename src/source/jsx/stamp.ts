import path from "node:path";
import MagicString from "magic-string";
import { ATTRIBUTE } from "../../protocol.ts";
import type { Stamped } from "../language.ts";
import { formatLocation, positionOf } from "../location.ts";
import { elements } from "./elements.ts";

// Marks each DOM element with the location of its tag, so a node on the page
// leads back to the source that made it. Components are not marked: they may
// not pass an unknown prop on.
export function stamp(file: string, source: string): Stamped | undefined {
  const hosts = elements(file, source).filter((element) => element.host);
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
