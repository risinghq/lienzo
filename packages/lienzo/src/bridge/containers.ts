// A selector, and the `@container` queries around it, outermost first.
export type Queried = { selector: string; queries: string[] };

const property = (at: number) => `--lienzo-held-${at}`;

function probe({ selector, queries }: Queried, at: number): string {
  const rule = `${selector}{${property(at)}:1}`;
  const held = queries.reduceRight((inner, query) => `@container ${query}{${inner}}`, rule);

  // An ancestor that matches the same selector must not pass the mark on.
  return `@property ${property(at)}{syntax:"*";inherits:false}${held}`;
}

// Whether the queries around each rule hold for a node its selector matches, or
// for the pseudo-element `box` of it. The CSSOM does not say which container a
// query reads, so the browser answers: a stylesheet that lives for this call
// marks the node under each query.
export function queriesHold(node: Element, rules: Queried[], box?: string): boolean[] {
  if (rules.every(({ queries }) => queries.length === 0)) return rules.map(() => true);

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(rules.map(probe).join("\n"));
  const before = document.adoptedStyleSheets;
  document.adoptedStyleSheets = [...before, sheet];

  try {
    const style = getComputedStyle(node, box);
    return rules.map((_rule, at) => style.getPropertyValue(property(at)) !== "");
  } finally {
    document.adoptedStyleSheets = before;
  }
}
