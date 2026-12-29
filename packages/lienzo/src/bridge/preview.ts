import { LANDING_MS } from "./ahead.ts";

const CHECK_MS = 16;

// A constructed sheet, because the page's observer does not see it: the canvas
// is not told to read the page again at every step of a drag. Each preview has
// its own, so that one can land while a later one still waits for its edit.
type Shown = { sheet: CSSStyleSheet; style: CSSStyleDeclaration; styles: Record<string, string> };
const previews = new Map<number, Shown>();

function force(style: CSSStyleDeclaration, styles: Record<string, string>) {
  for (const [property, value] of Object.entries(styles)) {
    style.setProperty(property, value, "important");
  }
}

export function preview(id: number, selector: string, styles: Record<string, string>) {
  const sheet = previews.get(id)?.sheet ?? new CSSStyleSheet();
  // A transition would trail the pointer, and would report the previewed value
  // as the page's own while `landed` looks under the preview.
  sheet.replaceSync(`${selector}{transition:none!important}`);
  const { style } = sheet.cssRules[0] as CSSStyleRule;
  force(style, styles);
  previews.set(id, { sheet, style, styles });

  if (!document.adoptedStyleSheets.includes(sheet)) {
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }
}

export const isPreviewing = () => previews.size > 0;

// What `read` tells at each of the values. Nothing paints in between, and the
// first value is read again at the end, so that no transition starts from
// another one when the sheet goes.
export function tryValues<T>(
  selector: string,
  property: string,
  values: string[],
  read: () => T,
): T[] {
  const trial = new CSSStyleSheet();
  trial.replaceSync(`${selector}{transition:none!important}`);
  const { style } = trial.cssRules[0] as CSSStyleRule;
  const adopted = [...document.adoptedStyleSheets];
  const at = (value: string) => {
    style.setProperty(property, value, "important");
    return read();
  };

  document.adoptedStyleSheets = [...adopted, trial];
  try {
    const results = values.map(at);
    at(values[0]!);
    return results;
  } finally {
    document.adoptedStyleSheets = adopted;
  }
}

// Whether the page itself already looks as the preview does. Nothing paints
// between the writes. A variable is compared by what it draws: its own text can
// be written in another way.
function landed(node: Element, { style, styles }: Shown): boolean {
  const properties = Object.keys(styles);
  const drawn = properties.filter((property) => !property.startsWith("--"));
  const look = () => {
    const computed = getComputedStyle(node);
    return drawn.map((property) => computed.getPropertyValue(property)).join();
  };

  const previewed = look();
  for (const property of properties) style.removeProperty(property);
  const own = look();
  force(style, styles);

  return own === previewed;
}

export async function endPreview(id: number, node: () => Element | undefined, landing: boolean) {
  const shown = previews.get(id);
  if (!shown) return;

  const deadline = performance.now() + LANDING_MS;
  while (landing && performance.now() < deadline) {
    const current = node();
    if (current && landed(current, shown)) break;
    await new Promise((resolve) => setTimeout(resolve, CHECK_MS));
  }

  previews.delete(id);
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== shown.sheet);
}
