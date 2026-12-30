import type { Plugin } from "vite";
import { TAGS } from "../protocol.ts";
import type { Tag } from "../source/stamp.ts";

// Svelte and Solid say, while developing, where the component tags that drew a
// node stand in the code they compiled, which holds lienzo's marks. So each
// compiled module first tells the page the address of each of its tags by that
// place.
export function tagPlaces() {
  const told = new Map<string, string>();

  const plugin: Plugin = {
    name: "lienzo:tag-places",
    enforce: "post",

    // On the first line, so that no line of the module moves.
    transform(code, id) {
      const statement = told.get(id);

      return statement === undefined ? undefined : { code: `${statement} ${code}`, map: null };
    },
  };

  return {
    plugin,

    // `file` is the name the framework gives the module `id`.
    keep(id: string, file: string, tags: Tag[]) {
      const addresses = Object.fromEntries(
        tags.map(({ line, column, at }) => [`${line}:${column}`, at]),
      );
      const held = `(globalThis[Symbol.for("${TAGS}")] ??= {})`;
      told.set(id, `${held}[${JSON.stringify(file)}] = ${JSON.stringify(addresses)};`);
    },
  };
}
