import type { RuleData } from "../../../src/protocol.ts";
import { run } from "../api.ts";

// A rule the browser applies to a node: the text of its stylesheet, its index
// among the sheet's top-level rules and its selector, which `rule.find` takes,
// and the file the sheet was served from, when the page names it.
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

// Top-level rules only: a rule under a condition or a layer holds for some
// screens or loses to unlayered rules, and lienzo does not edit it.
function matchingIn(sheet: CSSStyleSheet, node: Element): { index: number; selector: string }[] {
  const view = node.ownerDocument.defaultView!;
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return [];
  }

  return [...rules].flatMap((rule, index) => {
    if (!(rule instanceof view.CSSStyleRule)) return [];
    try {
      return node.matches(rule.selectorText) ? [{ index, selector: rule.selectorText }] : [];
    } catch {
      return [];
    }
  });
}

async function matchedOf(node: Element): Promise<Matched[]> {
  const sheets = [...node.ownerDocument.styleSheets];
  const found = await Promise.all(
    sheets.map(async (sheet) => {
      const rules = matchingIn(sheet, node);
      const css = rules.length ? await textOf(sheet) : undefined;
      const from = fileOf(sheet);

      return css === undefined
        ? []
        : rules.map(({ index, selector }) => ({
            css,
            index: String(index),
            selector,
            ...(from && { from }),
          }));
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

  return rules.filter(
    (rule, at) =>
      rules.findIndex((other) => other.file === rule.file && other.selector === rule.selector) ===
      at,
  );
}
