import { ORIGINAL, VARIATION, VERSION, type ShownVersion } from "../protocol.ts";

// Both functions below run in the page. A screenshot sends each one's text
// alone, so what it needs comes as arguments.

// Shows the named version of its variation and the base of every other one, as
// `baseOf` has it, and hides the rest.
//
// A version that is not the base is `hidden` in source, and a class such as
// `flex` would show it anyway, so the page also gets a rule that wins.
export function showVersion({
  shown,
  original,
  variation,
  version,
}: {
  shown: ShownVersion | null;
  original: string;
  variation: string;
  version: string;
}) {
  const nodes = [...document.querySelectorAll<HTMLElement>(`[${variation}]`)];
  if (nodes.length === 0) return;

  const rule = `[${variation}][hidden]{display:none!important}`;
  if (![...document.head.children].some(({ textContent }) => textContent === rule)) {
    const style = document.createElement("style");
    style.textContent = rule;
    document.head.append(style);
  }

  const isShown = (node: Element) =>
    node.getAttribute(variation) === shown?.variation &&
    node.getAttribute(version) === shown.version;
  const exists = nodes.some(isShown);

  const bases = new Map<string, string>();
  for (const node of nodes) {
    const name = node.getAttribute(variation)!;
    const own = node.getAttribute(version)!;
    if (!bases.has(name) || own === original) bases.set(name, own);
  }

  for (const node of nodes) {
    const name = node.getAttribute(variation)!;
    const chosen = exists && name === shown?.variation;
    const show = chosen ? isShown(node) : node.getAttribute(version) === bases.get(name);
    if (node.hasAttribute("hidden") === show) node.toggleAttribute("hidden", !show);
  }
}

export const showing = (shown: ShownVersion | null) => ({
  shown,
  original: ORIGINAL,
  variation: VARIATION,
  version: VERSION,
});

// Scrolls the variation to the middle of the window, or to its top when it is
// taller, and says whether the page has it. `scrollIntoView` would scroll the
// canvas around the frame too.
export function revealVariation({ variation, name }: { variation: string; name: string }) {
  const node = document.querySelector(`[${variation}="${CSS.escape(name)}"]:not([hidden])`);
  if (!node) return false;

  const { top, height } = node.getBoundingClientRect();
  scrollBy({ top: top - Math.max(0, (innerHeight - height) / 2), behavior: "instant" });

  return true;
}
