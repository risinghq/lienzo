const PLACE = "--lienzo-place";

// What can hold a brace or a semicolon that is not the stylesheet's own (a
// comment, a string, a bare `url()`, an escape), then the marks that split
// it, then any other text.
const TOKEN =
  /(\/\*[\s\S]*?\*\/)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\(\s*[^"'\s)][^)]*\)|\\[\s\S]|([{};])|[\w-]+|\S/gi;

// The stylesheet with a declaration at the head of each rule that states the
// offset the rule starts at. An at-rule gets none: a group holds rules.
function marked(css: string): string {
  let out = "";
  let copied = 0;
  let start: number | undefined;

  for (const token of css.matchAll(TOKEN)) {
    const [text, comment, mark] = token;
    if (comment) continue;

    if (!mark) {
      start ??= token.index;
      continue;
    }

    if (mark === "{" && start !== undefined && css[start] !== "@") {
      const end = token.index + text.length;
      out += `${css.slice(copied, end)}${PLACE}:${start};`;
      copied = end;
    }
    start = undefined;
  }

  return out + css.slice(copied);
}

function pair(held: CSSRuleList, twins: CSSRuleList, places: Map<CSSRule, number>) {
  // A constructed stylesheet takes no `@import`.
  const rules = [...held].filter((rule) => !(rule instanceof CSSImportRule));

  // A script of the page added or removed a rule, so the text is not the list.
  if (rules.length !== twins.length) return;

  rules.forEach((rule, at) => {
    const twin = twins[at]!;

    if (rule instanceof CSSStyleRule && twin instanceof CSSStyleRule) {
      const place = twin.style.getPropertyValue(PLACE);
      if (place && twin.selectorText === rule.selectorText) places.set(rule, Number(place));
    } else if (rule instanceof CSSGroupingRule && twin instanceof CSSGroupingRule) {
      pair(rule.cssRules, twin.cssRules, places);
    }
  });
}

// Where each style rule the browser holds starts in the stylesheet's text, as
// an offset. The CSSOM does not say, and neither a rule's index nor its
// selector does: the browser drops a rule it cannot parse and writes selectors
// its own way. So the browser parses the text again with the offsets in it,
// and the rules of the two parses pair one to one.
export function placesOf(held: CSSRuleList, css: string): Map<CSSRule, number> {
  const places = new Map<CSSRule, number>();
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(marked(css));
  pair(held, sheet.cssRules, places);

  return places;
}
