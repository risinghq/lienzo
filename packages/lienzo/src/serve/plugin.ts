import path from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import type { Agents } from "../attend/runner.ts";
import { idsIn } from "../project/address.ts";
import type { Project } from "../project/project.ts";
import { bridgeScript } from "../bridge/script.ts";
import { INLINE } from "../protocol.ts";
import { familyOf } from "../source/family.ts";
import { languageOf } from "../source/language.ts";
import { stamp } from "../source/stamp.ts";
import { canvasPlugin } from "./canvas-plugin.ts";
import { hearing } from "./resend.ts";
import { settle } from "./settle.ts";
import { tagPlaces } from "./tags.ts";

// Marks the elements of every file a language reads with their addresses,
// while the dev server runs. With a project it also serves the canvas, which
// can start one of the `agents`, and an address is the element's id. A build is
// left alone unless `build` is set, and its addresses are locations, which name
// the same elements in every checkout of a commit.
export default function lienzo(
  project?: Project,
  { build = false, agents }: { build?: boolean; agents?: Agents } = {},
): Plugin[] {
  const places = tagPlaces();
  let root = "";
  let server: ViteDevServer | undefined;

  // Only React and Vue components keep a mark. In an Astro file, one on `<script>`
  // would turn off Astro's processing of it.
  const usagesIn = (file: string) => {
    if (!server) return undefined;

    const family = familyOf(file);
    if (family === "vue") return "vue";

    return family === "jsx" && project?.classAttribute === "className" ? "react" : undefined;
  };

  const isSolid = (file: string) => familyOf(file) === "jsx" && !usagesIn(file);

  // The name a framework gives the file of a component tag when it says where the
  // tag is. Svelte takes the one lienzo sees, and Solid the one under Vite's root.
  const placed = (file: string, id: string) => {
    if (familyOf(file) === "svelte") return file;

    return isSolid(file) ? path.posix.relative(root, id) : undefined;
  };

  // The file's text with its marks, or nothing when it takes none. Throws on a
  // file lienzo cannot read.
  const marked = (id: string, code: string) => {
    const found = languageOf(id);
    if (!found.ok) return undefined;

    // Addresses are relative to the project root, which a framework's
    // Vite root may sit under: Nuxt's is the `app/` directory.
    const relative = path
      .relative(project?.root ?? root, id)
      .split(path.sep)
      .join("/");
    if (relative.startsWith("..")) return undefined;

    const stamped = stamp(found.language, relative, code, {
      usages: usagesIn(relative),
      named: server !== undefined && isSolid(relative),
      address: server && project ? idsIn(project, relative, code) : undefined,
    });
    const name = server && placed(relative, id);
    if (name && stamped) places.keep(id, name, stamped.tags());

    return stamped && { code: stamped.code, map: stamped.map };
  };

  const plugin: Plugin = {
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
    },

    // The page carries the script that answers the canvas, inline, so a build
    // on any origin has it with no request.
    transformIndexHtml: {
      order: "pre",
      async handler() {
        return [
          {
            tag: "script",
            attrs: { [INLINE]: "" },
            children: await bridgeScript(),
            injectTo: "head-prepend" as const,
          },
        ];
      },
    },

    // Before the framework's own transforms, which compile the template away:
    // Solid's plugin and Svelte's preprocessor are `pre` too.
    transform: {
      order: "pre",
      handler(code, id) {
        const client = project && server && hearing(id, code);
        if (client) return client;

        // A query asks for a part of the file, as Svelte asks for a
        // component's style, or for another form of it, as `?raw` does.
        if (id.includes("?") || id.includes("/node_modules/")) return undefined;

        // A file lienzo cannot read goes to the framework as it is, and the
        // framework reports the error at its own line.
        try {
          return marked(id, code);
        } catch (error) {
          this.warn(`left unmarked: ${error instanceof Error ? error.message : String(error)}`);
          return undefined;
        }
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

  // Astro compares a changed file with the text it compiled, which holds the
  // marks. Given the file as written, it takes each edit of a style for one of
  // the markup and reloads the page.
  const reread: Plugin = {
    name: "lienzo:reread",
    apply: "serve",

    // Astro's own plugin comes earlier in the list.
    handleHotUpdate: {
      order: "pre",
      handler(context) {
        const { file, read } = context;
        if (familyOf(file) !== "astro") return;

        context.read = async () => {
          const code = await read();
          try {
            return marked(file, code)?.code ?? code;
          } catch {
            return code;
          }
        };
      },
    },
  };

  return [
    settle,
    plugin,
    reread,
    places.plugin,
    ...(project ? [canvasPlugin(project, agents)] : []),
  ];
}
