import MagicString from "magic-string";
import { stamp } from "../stamp.ts";
import { styles } from "./elements.ts";
import { html } from "./html.ts";
import { isShell } from "./shell.ts";

// The page with a location on each element. A shell stays as it is, since its
// framework stamps what it draws.
export function stampPage(file: string, source: string): string {
  if (isShell(source)) return source;

  return stamp(html, file, source)?.code ?? source;
}

// Gives each style block a source map to the page's file, which Vite sends
// without one. `path` is the file's absolute path. A stamp changes only tags,
// so the blocks of `stamped` are those of `source`, further along.
export function mapStyles(file: string, path: string, source: string, stamped: string): string {
  const out = new MagicString(stamped);
  const written = styles(file, source);

  for (const [index, block] of styles(file, stamped).entries()) {
    const { start, css } = written[index]!;
    if (!css.trim()) continue;

    const map = new MagicString(source)
      .snip(start, start + css.length)
      .generateMap({ source: path, hires: "boundary" });
    out.appendLeft(block.start + block.css.length, `/*# sourceMappingURL=${map.toUrl()} */`);
  }

  return out.toString();
}
