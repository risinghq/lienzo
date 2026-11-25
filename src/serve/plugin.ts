import path from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import type { Project } from "../project/project.ts";
import { languageOf } from "../source/language.ts";
import { middleware } from "./middleware.ts";

// Stamps source locations on the elements of every file a language reads,
// while the dev server runs. A build is left alone. With a project, it also
// serves the canvas.
export default function lienzo(project?: Project): Plugin {
  let root = "";
  let server: ViteDevServer | undefined;

  return {
    name: "lienzo",
    apply: "serve",
    enforce: "pre",

    configResolved(config) {
      root = config.root;
    },

    configureServer(dev) {
      server = dev;
      if (project) dev.middlewares.use(middleware(project));
    },

    // Before the framework's own `pre` transform, which compiles the template
    // away: Solid's plugin is `pre` too.
    transform: {
      order: "pre",
      handler(code, id) {
        const file = id.split("?")[0]!;
        if (file.includes("/node_modules/")) return undefined;

        const found = languageOf(file);
        if (!found.ok) return undefined;

        const relative = path.relative(root, file).split(path.sep).join("/");
        if (relative.startsWith("..")) return undefined;

        return found.language.stamp(relative, code);
      },
    },

    // A page the server renders from a module the browser never loads gets no
    // hot update, so it reloads. Vite has invalidated the module by now.
    hotUpdate(options) {
      if (this.environment.config.consumer !== "server" || options.modules.length === 0) return;

      const client = server?.environments.client;
      if (!client || client.moduleGraph.getModulesByFile(options.file)?.size) return;

      client.hot.send({ type: "full-reload", path: "*" });
    },
  };
}
