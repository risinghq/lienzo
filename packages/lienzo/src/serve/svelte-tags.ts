import type { Plugin } from "vite";
import { SVELTE_TAGS } from "../protocol.ts";
import type { Tag } from "../source/stamp.ts";

// Svelte keeps on a node, while developing, where the component tags over it
// stand in the code it compiled, and nothing of their props. So each compiled
// module tells the page the address of each of its tags by that place.
export function svelteTags() {
  const told = new Map<string, string>();

  const plugin: Plugin = {
    name: "lienzo:svelte-tags",
    enforce: "post",

    transform(code, id) {
      const line = told.get(id);

      return line === undefined ? undefined : { code: `${code}\n${line}\n`, map: null };
    },
  };

  return {
    plugin,

    keep(id: string, file: string, tags: Tag[]) {
      const addresses = Object.fromEntries(
        tags.map(({ line, column, at }) => [`${line}:${column}`, at]),
      );
      const held = `(globalThis[Symbol.for("${SVELTE_TAGS}")] ??= {})`;
      told.set(id, `${held}[${JSON.stringify(file)}] = ${JSON.stringify(addresses)};`);
    },
  };
}
