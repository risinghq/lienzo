import type { RuleData } from "../../../src/protocol.ts";
import { run } from "../api.ts";

// A rule the browser applies to a node: the text of its stylesheet, its index
// in the sheet and its selector, which `rule.find` takes, and the file the
// sheet was served from, when the page names it.
type Matched = { css: string; index: string; selector: string; from?: string };

// Vite names the module of each `<style>` it injects, `/src/App.svelte?svelte&
// type=style&lang.css`; the path before the query is the file.
function fileOf(sheet: CSSStyleSheet): string | undefined {
  const id = (sheet.ownerNode as Element | null)?.getAttribute?.("data-vite-dev-id");

  return id?.startsWith("/") ? id.split("?")[0] : undefined;
}

// A `<style>` holds its text. A linked sheet is fetched, from the cache the
// page loaded it into.
async function textOf(sheet: CSSStyleSheet): Promise<string | undefined> {
  const owner = sheet.ownerNode;
  if (owner?.nodeName === "STYLE") return owner.textContent ?? undefined;
  if (!sheet.href) return undefined;

  try {
    return await (await fetch(sheet.href)).text();
  } catch {
    return undefined;
  }
}

type Found = { index: string; selector: string };

// The rules of a group that hold in the node's frame: a `@media` query the
// frame's viewport meets, a `@supports` condition its browser meets, and every
// `@layer` block. Whether a `@container` query holds depends on a container
// the CSSOM does not name, so its rules are left out.
function heldRules(rule: CSSRule, view: Window & typeof globalThis): CSSRuleList | undefined {
  if (rule instanceof view.CSSMediaRule) {
    return view.matchMedia(rule.conditionText).matches ? rule.cssRules : undefined;
  }
  if (rule instanceof view.CSSSupportsRule) {
    return view.CSS.supports(rule.conditionText) ? rule.cssRules : undefined;
  }

  return rule instanceof view.CSSLayerBlockRule ? rule.cssRules : undefined;
}

// The style rules that match the node, at an index `rule.find` takes: their
// position in `rules`, after the positions of the groups they sit in.
function matchingIn(rules: CSSRuleList, node: Element, path: number[]): Found[] {
  const view = node.ownerDocument.defaultView! as Window & typeof globalThis;

  return [...rules].flatMap((rule, at) => {
    const index = [...path, at];

    if (!(rule instanceof view.CSSStyleRule)) {
      const held = heldRules(rule, view);
      return held ? matchingIn(held, node, index) : [];
    }

    try {
      return node.matches(rule.selectorText)
        ? [{ index: index.join("."), selector: rule.selectorText }]
        : [];
    } catch {
      return [];
    }
  });
}

function matchingInSheet(sheet: CSSStyleSheet, node: Element): Found[] {
  try {
    return matchingIn(sheet.cssRules, node, []);
  } catch {
    return [];
  }
}

async function matchedOf(node: Element): Promise<Matched[]> {
  const sheets = [...node.ownerDocument.styleSheets];
  const found = await Promise.all(
    sheets.map(async (sheet) => {
      const rules = matchingInSheet(sheet, node);
      const css = rules.length ? await textOf(sheet) : undefined;
      const from = fileOf(sheet);

      return css === undefined
        ? []
        : rules.map((rule) => ({ css, ...rule, ...(from && { from }) }));
    }),
  );

  return found.flat();
}

// The project's rules that style the node, in the order the page holds them,
// each once. A rule whose stylesheet has no source map, or whose source lienzo
// cannot edit, such as Sass, is left out.
export async function rulesOf(node: Element): Promise<RuleData[]> {
  const results = await Promise.all(
    (await matchedOf(node)).map((matched) => run("rule.find", matched)),
  );
  const rules = results.flatMap((result) => (result.ok ? [result.data as RuleData] : []));

  return rules.filter((rule, at) => rules.findIndex((other) => sameRule(other, rule)) === at);
}

// A rule is the same rule while its file, selector and condition stay, though
// its declarations change.
export const ruleKey = (rule: RuleData) => [rule.file, rule.selector, rule.condition].join("\n");

export const sameRule = (one: RuleData, other: RuleData) => ruleKey(one) === ruleKey(other);
