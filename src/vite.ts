import path from "node:path";
import type { Plugin } from "vite";
import type { Project } from "./project.ts";
import { middleware } from "./server.ts";
import { stamp } from "./stamp.ts";

// Stamps source locations on JSX elements while the dev server runs. A build
// is left alone. With a project, it also serves the canvas.
export default function lienzo(project?: Project): Plugin {
  let root = "";
  return {
    name: "lienzo",
    apply: "serve",
    enforce: "pre",
    configResolved(config) {
      root = config.root;
    },
    configureServer(server) {
      if (project) server.middlewares.use(middleware(project));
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
