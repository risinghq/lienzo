// The rules of the page's stylesheets that apply to an element, and to the
// boxes `::before` and `::after` draw in it.
import { queriesHold, type Queried } from "./containers.ts";
import { placesOf } from "./places.ts";
import type { Matched } from "./protocol.ts";

const GENERATED = ["::before", "::after"] as const;
type Generated = (typeof GENERATED)[number];

type Selects = (selector: string) => boolean;

// Vite names the module of each `<style>` it injects, `/src/App.svelte?svelte&
// type=style&lang.css`; the path before the query is the file.
function fileOf(sheet: CSSStyleSheet): string | undefined {
  const id = (sheet.ownerNode as Element | null)?.getAttribute?.("data-vite-dev-id");

  return id?.startsWith("/") ? id.split("?")[0] : undefined;
}

// A `<style>` holds its text. A linked sheet is fetched as a `<link>` asks for
// it: Vite answers any other request for a `.css` file with a script.
async function textOf(sheet: CSSStyleSheet): Promise<string | undefined> {
  const owner = sheet.ownerNode;
  if (owner?.nodeName === "STYLE") return owner.textContent ?? undefined;
  if (!sheet.href) return undefined;

  try {
    const headers = { accept: "text/css,*/*;q=0.1" };

    return await (await fetch(sheet.href, { headers })).text();
  } catch {
    return undefined;
  }
}

// The rules of a group that hold in this page: a `@media` query the viewport
// meets, a `@supports` condition the browser meets, and every `@layer` block.
// A `@container` query holds for some nodes and not others, so `queriesHold`
// settles it for each rule in it.
function heldRules(rule: CSSRule): CSSRuleList | undefined {
  if (rule instanceof CSSMediaRule) {
    return matchMedia(rule.conditionText).matches ? rule.cssRules : undefined;
  }
  if (rule instanceof CSSSupportsRule) {
    return CSS.supports(rule.conditionText) ? rule.cssRules : undefined;
  }

  return rule instanceof CSSLayerBlockRule || rule instanceof CSSContainerRule
    ? rule.cssRules
    : undefined;
}

// `matches` never matches a pseudo-element, so its name gives way to a selector
// any element meets. A rule that names the element too is the element's own.
function selecting(node: Element, box: Generated | undefined): Selects {
  if (!box) return (selector) => node.matches(selector);

  return (selector) => !node.matches(selector) && node.matches(selector.replaceAll(box, ":is(*)"));
}

// The style rules that select the node or its box, whether or not the queries
// around them hold for it.
function matchingIn(
  rules: CSSRuleList,
  selects: Selects,
  queries: string[] = [],
): (Queried & { rule: CSSStyleRule })[] {
  return [...rules].flatMap((rule) => {
    if (!(rule instanceof CSSStyleRule)) {
      const held = heldRules(rule);
      const inner = rule instanceof CSSContainerRule ? [...queries, rule.conditionText] : queries;

      return held ? matchingIn(held, selects, inner) : [];
    }

    try {
      return selects(rule.selectorText) ? [{ rule, selector: rule.selectorText, queries }] : [];
    } catch {
      return [];
    }
  });
}

function matchingInSheet(sheet: CSSStyleSheet, node: Element, box?: Generated): CSSStyleRule[] {
  try {
    const found = matchingIn(sheet.cssRules, selecting(node, box));
    const held = queriesHold(node, found, box);

    return found.flatMap(({ rule }, at) => (held[at] ? [rule] : []));
  } catch {
    return [];
  }
}

const isDrawn = (node: Element, box: Generated) =>
  !["none", "normal"].includes(getComputedStyle(node, box).content);

export async function matchedBy(node: Element): Promise<Matched[]> {
  const boxes = GENERATED.filter((box) => isDrawn(node, box));

  const found = await Promise.all(
    [...document.styleSheets].map(async (sheet) => {
      const own = matchingInSheet(sheet, node);
      // One rule can style both boxes.
      const generated = new Set(boxes.flatMap((box) => matchingInSheet(sheet, node, box)));
      const css = own.length || generated.size ? await textOf(sheet) : undefined;
      if (css === undefined) return [];

      const places = placesOf(sheet.cssRules, css);
      const offsetsOf = (rules: CSSStyleRule[]) => rules.flatMap((rule) => places.get(rule) ?? []);
      const offsets = { own: offsetsOf(own), generated: offsetsOf([...generated]) };
      const from = fileOf(sheet);

      return offsets.own.length || offsets.generated.length
        ? [{ css, offsets, ...(from && { from }) }]
        : [];
    }),
  );

  return found.flat();
}
