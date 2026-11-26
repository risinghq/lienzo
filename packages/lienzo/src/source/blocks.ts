import path from "node:path";
import { languageOf, type StyleBlock } from "./language.ts";
import { refuse, type Refusal } from "./refusal.ts";

type Reader = (file: string, source: string) => StyleBlock[];

const whole: Reader = (_file, source) => [{ start: 0, css: source }];

function readerOf(file: string): { ok: true; read: Reader } | Refusal {
  if (path.extname(file) === ".css") return { ok: true, read: whole };

  const found = languageOf(file);
  const styles = found.ok ? found.language.styles : undefined;

  return styles
    ? { ok: true, read: styles }
    : refuse(`${file} is not a stylesheet or a component with style blocks`);
}

// Whether lienzo reads CSS in the file, from its name alone.
export function holdsCss(file: string): { ok: true } | Refusal {
  const reader = readerOf(file);

  return reader.ok ? { ok: true } : reader;
}

// The CSS of a file: all of a stylesheet, or each style block of a component.
// A block in Sass, Less or another language is refused: a preprocessor turns
// it into other CSS, so a rule found in the browser cannot be placed in it.
export function blocksOf(
  file: string,
  source: string,
): { ok: true; blocks: StyleBlock[] } | Refusal {
  const reader = readerOf(file);
  if (!reader.ok) return reader;

  const blocks = reader.read(file, source);
  const other = blocks.find((block) => block.lang !== undefined && block.lang !== "css");
  if (other) return refuse(`${file} has a <style lang="${other.lang}">; lienzo edits plain CSS`);

  return { ok: true, blocks };
}
