import type { Plugin } from "vite";

// What Vite asks of a stylesheet that a page links with `<link>`.
const LINKED = /\.css\?(?:.*&)?direct\b/;

// Writes a source map into each linked stylesheet, as Vite does for one a
// script imports, so `rule.find` can name the file of a rule in the page. For
// a linked one Vite writes no map when no plugin changed its CSS, and otherwise
// one that names its source relative to a file the page does not know.
export function linkedStyles(): Plugin {
  return {
    name: "lienzo:linked-styles",
    apply: "serve",
    enforce: "post",

    transform(css, id) {
      if (!LINKED.test(id)) return undefined;

      // The map names each source by its absolute path. A plugin such as
      // Tailwind's leaves the request's query on it.
      const map = this.getCombinedSourcemap();
      const sources = map.sources.map((source) => source.replace(/\?.*$/, ""));
      const text = Buffer.from(JSON.stringify({ ...map, sources })).toString("base64");
      const comment = `/*# sourceMappingURL=data:application/json;base64,${text} */`;

      return { code: `${css}\n${comment}`, map: { mappings: "" } };
    },
  };
}
