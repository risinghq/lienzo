import { readFile } from "node:fs/promises";
import { parse, type ChildNode, type Container } from "postcss";
import type { Plugin } from "vite";
import { astro } from "../source/astro/astro.ts";
import type { StyleBlock } from "../source/language.ts";
import { positionsIn, type Position } from "../source/location.ts";

// What Astro asks of a component's nth style block.
const STYLE = /^(.+\.astro)\?astro&type=style&index=(\d+)/;

type Group = Container<ChildNode>;

const groupsIn = (container: Group): Group[] =>
  (container.nodes ?? []).filter((node): node is Group & ChildNode =>
    ["rule", "atrule"].includes(node.type),
  ) as unknown as Group[];

// Astro's compiler scopes the selectors and drops the comments, and keeps every
// rule in its place, so the rules of the two texts pair by order. A PostCSS
// plugin of the project may add or drop some; those of that group then have no
// place in the source.
function pair(compiled: Group, written: Group, place: (node: Group, from: Group) => void) {
  const nodes = groupsIn(compiled);
  const origins = groupsIn(written);
  if (nodes.length !== origins.length) return;

  nodes.forEach((node, at) => {
    place(node, origins[at]!);
    pair(node, origins[at]!, place);
  });
}

// The place of a rule the source does not hold. No rule of a component starts
// there, so `rule.find` refuses it.
const NOWHERE: Position = { line: 1, column: 1 };

// The map from a block's compiled CSS to the component, one place for each rule.
function mapOf(css: string, file: string, source: string, block: StyleBlock): string {
  const compiled = parse(css);
  const positionAt = positionsIn(source);

  const places = new Map<unknown, Position>();
  pair(compiled, parse(block.css), (node, from) => {
    places.set(node, positionAt(block.start + from.source!.start!.offset));
  });

  // PostCSS maps a node to where its `source` says it was written.
  compiled.walk((node) => {
    const place = { ...(places.get(node) ?? places.get(node.parent) ?? NOWHERE), offset: 0 };
    const input = Object.assign(Object.create(node.source!.input), { file });
    node.source = { input, start: place, end: place };
  });

  const { map } = compiled.toResult({
    from: file,
    to: file,
    map: { inline: false, annotation: false, prev: false, sourcesContent: false },
  });

  // PostCSS names the component relative to itself.
  return JSON.stringify({ ...map.toJSON(), sources: [file] });
}

// Writes the source map Astro leaves out of a component's scoped style, so
// `rule.find` can name the rule the browser applies. Without one the canvas
// sees only the shared stylesheets, and edits a rule that styles more than the
// component.
export function astroStyles(): Plugin {
  return {
    name: "lienzo:astro-styles",
    apply: "serve",
    enforce: "pre",

    async transform(css, id) {
      const [, file, index] = STYLE.exec(id) ?? [];
      if (!file) return undefined;

      try {
        const source = await readFile(file, "utf8");
        const block = astro.styles!(file, source)[Number(index)];

        return block && !block.lang
          ? { code: css, map: mapOf(css, file, source, block) }
          : undefined;
      } catch {
        // The file changed under the request, and Astro serves it again.
        return undefined;
      }
    },
  };
}
