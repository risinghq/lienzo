// Tailwind's engine with its own stylesheets at hand, in place of the package
// that reads them from a disk.
import { __unstable__loadDesignSystem as load, compile } from "tailwindcss";
import index from "tailwindcss/index.css?raw";
import preflight from "tailwindcss/preflight.css?raw";
import theme from "tailwindcss/theme.css?raw";
import utilities from "tailwindcss/utilities.css?raw";

const SHEETS: Record<string, string> = {
  tailwindcss: index,
  "./preflight.css": preflight,
  "./theme.css": theme,
  "./utilities.css": utilities,
};

async function loadStylesheet(id: string, base: string) {
  const content = SHEETS[id];
  if (content === undefined) throw new Error(`the playground has no stylesheet ${id}`);

  return { path: id, base, content };
}

export const __unstable__loadDesignSystem = (css: string, { base }: { base: string }) =>
  load(css, { base, loadStylesheet });

// What may be a class in a source: any run without a space or a quote. Tailwind
// drops those it does not know.
const WORDS = /[^\s"'`{}<>]+/g;

// The stylesheet of the classes that the sources write.
export async function stylesheetOf(css: string, sources: string[]): Promise<string> {
  const words = new Set(sources.flatMap((source) => source.match(WORDS) ?? []));
  const { build } = await compile(css, { loadStylesheet });

  return build([...words]);
}
