import path from "node:path";
import type { Plugin } from "vite";
import { stamp } from "./stamp.ts";

// Stamps source locations on JSX elements while the dev server runs. A build
// is left alone.
export default function lienzo(): Plugin {
  let root = "";
  return {
    name: "lienzo",
    apply: "serve",
    enforce: "pre",
    configResolved(config) {
      root = config.root;
    },
    transform(code, id) {
      const file = id.split("?")[0]!;
      if (!/\.[jt]sx$/.test(file) || file.includes("/node_modules/")) return undefined;
      const relative = path.relative(root, file).split(path.sep).join("/");
      if (relative.startsWith("..")) return undefined;
      return stamp(relative, code);
    },
  };
}
