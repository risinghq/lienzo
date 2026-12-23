import { baseOf, VARIATION, VERSION, type ShownVersion } from "../protocol.ts";
import type { PageVariation, Ref } from "./protocol.ts";
import { revealVariation, showVersion, showing } from "./version.ts";

// Shows one version of each variation the page holds, and tells the canvas what
// it holds. A hot update brings back what the source says, so `refresh` runs
// after each change of the page.
export function variationsIn(
  refOf: (node: Element) => Ref | null,
  told: (variations: PageVariation[]) => void,
) {
  let shown: ShownVersion | null = null;
  let revealing = false;
  let last: string | undefined;

  // The base versions, hidden here and not in source. A framework that keeps the
  // node when the versions go does not know of the attribute, so it would stay.
  let covered: Element[] = [];

  function held(): PageVariation[] {
    const found = new Map<string, PageVariation>();

    for (const node of document.querySelectorAll(`[${VARIATION}][${VERSION}]`)) {
      const name = node.getAttribute(VARIATION)!;
      const version = node.getAttribute(VERSION)!;
      const variation = found.get(name) ?? { name, versions: [], shown: "" };
      found.set(name, variation);

      const ref = refOf(node);
      if (ref && !variation.versions.some((one) => one.name === version)) {
        variation.versions.push({ name: version, ref });
      }
      if (!node.hasAttribute("hidden")) variation.shown = version;
    }

    return [...found.values()];
  }

  function coveredNow(): Element[] {
    const nodes = [...document.querySelectorAll(`[${VARIATION}][${VERSION}]`)];
    const versionsOf = (name: string) =>
      nodes
        .filter((node) => node.getAttribute(VARIATION) === name)
        .map((node) => node.getAttribute(VERSION)!);

    return nodes.filter(
      (node) =>
        node.hasAttribute("hidden") &&
        node.getAttribute(VERSION) === baseOf(versionsOf(node.getAttribute(VARIATION)!)),
    );
  }

  function refresh() {
    for (const node of covered) if (!node.hasAttribute(VARIATION)) node.removeAttribute("hidden");
    showVersion(showing(shown));
    covered = coveredNow();

    if (revealing && shown) {
      revealing = !revealVariation({ variation: VARIATION, name: shown.variation });
    }

    const now = held();
    const key = JSON.stringify(now);
    if (key === last) return;
    last = key;
    told(now);
  }

  function show(version: ShownVersion | null, reveal: boolean) {
    shown = version;
    revealing = reveal;
    refresh();
  }

  return { refresh, show };
}
