import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import type { Project } from "../project/project.ts";
import { bridgeScript } from "../bridge/script.ts";
import { familyOf } from "../source/family.ts";
import { html } from "../source/html/html.ts";
import { mapStyles, stampPage } from "../source/html/page.ts";
import { languageOf } from "../source/language.ts";
import { stamp } from "../source/stamp.ts";
import { middleware } from "./middleware.ts";
import { resend } from "./resend.ts";

// Whether the text is the file's own. Another plugin may have changed it, or a
// server may have made it up, and a location in it then names another place.
async function isWritten(file: string, text: string): Promise<boolean> {
  try {
    return (await readFile(file, "utf8")) === text;
  } catch {
    return false;
  }
}

// Stamps source locations on the elements of every file a language reads,
// while the dev server runs. A build is left alone unless `build` is set. With
// a project, it also serves the canvas.
export default function lienzo(project?: Project, { build = false } = {}): Plugin {
  let root = "";
  let server: ViteDevServer | undefined;

  // Solid has no component left in the page to carry a mark.
  const usagesIn = (file: string) => {
    if (!server) return undefined;
    if (familyOf(file) === "vue") return "vue";
    return project?.classAttribute === "className" ? "react" : undefined;
  };

  // Locations are relative to the project root, which a framework's Vite root
  // may sit under: Nuxt's is the `app/` directory.
  const relativeOf = (file: string): string | undefined => {
    const relative = path
      .relative(project?.root ?? root, file)
      .split(path.sep)
      .join("/");

    return relative.startsWith("..") ? undefined : relative;
  };

  return {
    name: "lienzo",
    apply: (_, env) => build || env.command === "serve",
    enforce: "pre",

    // A stylesheet then carries an inline map to its source, which `rule.find`
    // reads to name the rule the browser applies.
    config: () => ({ css: { devSourcemap: true } }),

    configResolved(config) {
      root = config.root;
    },

    configureServer(dev) {
      server = dev;
      if (!project) return;
      const client = `${dev.config.base}@vite/client`;
      dev.middlewares.use(middleware(project, client, resend(dev.watcher)));
    },

    // The page carries the script that answers the canvas, inline, so a build
    // on any origin has it with no request. Vite hands a page's HTML to this
    // hook alone while it serves, so its elements are stamped here.
    transformIndexHtml: {
      order: "pre",
      async handler(source, { filename, server: serving }) {
        const bridge = {
          tag: "script",
          attrs: { "data-lienzo-bridge": "" },
          children: await bridgeScript(),
          injectTo: "head-prepend" as const,
        };
        const relative = relativeOf(filename);
        if (relative === undefined || !(await isWritten(filename, source))) return [bridge];

        // A build ships the page, and a source map would carry this path.
        const stamped = stampPage(relative, source);
        const page = serving ? mapStyles(relative, filename, source, stamped) : stamped;

        return { html: page, tags: [bridge] };
      },
    },

    // Before the framework's own transforms, which compile the template away:
    // Solid's plugin and Svelte's preprocessor are `pre` too.
    transform: {
      order: "pre",
      handler(code, id) {
        // A query asks for a part of the file, as Svelte asks for a
        // component's style, or for another form of it, as `?raw` does.
        if (id.includes("?") || id.includes("/node_modules/")) return undefined;

        // A build sends a page through here too, before `transformIndexHtml`.
        const found = languageOf(id);
        if (!found.ok || found.language === html) return undefined;

        const relative = relativeOf(id);
        if (relative === undefined) return undefined;

        // A file lienzo cannot read goes to the framework as it is, and the
        // framework reports the error at its own line.
        try {
          // Solid has no component left in the page to carry a mark.
          return stamp(found.language, relative, code, { usages: usagesIn(relative) });
        } catch (error) {
          this.warn(`left unmarked: ${error instanceof Error ? error.message : String(error)}`);
          return undefined;
        }
      },
    },

    // A page the server renders from a module the browser never loads gets no
    // hot update, so it reloads. Vite has invalidated the module by now.
    hotUpdate(options) {
      // Vite reloads `/about.html` when that file changes, but not `/about`,
      // where it serves the same page.
      if (this.environment.name === "client" && options.file.endsWith(".html")) {
        const page = path.relative(root, options.file).split(path.sep).join("/");
        this.environment.hot.send({
          type: "full-reload",
          path: `/${page.slice(0, -".html".length)}`,
        });
      }

      if (this.environment.config.consumer !== "server" || options.modules.length === 0) return;

      const client = server?.environments.client;
      if (!client || client.moduleGraph.getModulesByFile(options.file)?.size) return;

      client.hot.send({ type: "full-reload", path: "*" });
    },
  };
}
