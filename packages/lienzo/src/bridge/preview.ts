import { LANDING_MS } from "./ahead.ts";

const CHECK_MS = 16;

// A constructed sheet, because the page's observer does not see it: the canvas
// is not told to read the page again at every step of a drag. Each preview has
// its own, so that one can land while a later one still waits for its edit.
type Shown = {
  selector: string;
  sheet: CSSStyleSheet;
  style: CSSStyleDeclaration;
  styles: Record<string, string>;
};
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
  previews.set(id, { selector, sheet, style, styles });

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

function lift({ style, styles }: Shown) {
  for (const property of Object.keys(styles)) style.removeProperty(property);
}

// Whether the page itself already looks as the preview does. The other previews
// are lifted for it: a later one of the same property would hide that the page
// still has the old value. Nothing paints between the writes. A variable is
// compared by what it draws: its own text can be written in another way.
function landed(node: Element, shown: Shown): boolean {
  const drawn = Object.keys(shown.styles).filter((property) => !property.startsWith("--"));
  const look = () => {
    const computed = getComputedStyle(node);
    return drawn.map((property) => computed.getPropertyValue(property)).join();
  };

  const others = [...previews.values()].filter((one) => one !== shown);
  for (const other of others) lift(other);
  const previewed = look();
  lift(shown);
  const own = look();
  for (const { style, styles } of previews.values()) force(style, styles);

  return own === previewed;
}

function remove(id: number) {
  const shown = previews.get(id);
  previews.delete(id);
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== shown?.sheet);
}

// The page went from the value before an earlier edit to the one of a later
// edit, so the earlier value will never show.
function removeReplaced(by: number, { selector, styles }: Shown) {
  for (const [id, earlier] of previews) {
    const isReplaced = Object.keys(earlier.styles).every((property) => property in styles);
    if (id < by && earlier.selector === selector && isReplaced) remove(id);
  }
}

export async function endPreview(id: number, node: () => Element | undefined, landing: boolean) {
  const deadline = performance.now() + LANDING_MS;
  while (landing && performance.now() < deadline) {
    const shown = previews.get(id);
    if (!shown) return;

    const current = node();
    if (current && landed(current, shown)) {
      removeReplaced(id, shown);
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, CHECK_MS));
  }

  remove(id);
}
