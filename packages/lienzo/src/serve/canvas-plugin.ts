import type { Plugin, ViteDevServer } from "vite";
import type { Agents } from "../attend/runner.ts";
import type { Project } from "../project/project.ts";
import { middleware } from "./middleware.ts";
import { resend } from "./resend.ts";
import { reuseChanged } from "./reuse.ts";

// The path the site is served under, ending in "/". Astro keeps its base from
// Vite and only defines it for the code. A framework that holds Vite as a
// middleware, as Nuxt does, gives it a base for its modules and not the site's.
function baseOf({ config }: ViteDevServer): string | undefined {
  const defined = config.define?.["import.meta.env.BASE_URL"];
  if (typeof defined === "string") return `${JSON.parse(defined)}/`.replace(/\/+$/, "/");

  return config.server.middlewareMode ? undefined : config.base;
}

// Serves the canvas on the project's dev server. It answers before anything
// else there: Astro puts a check of its base at the front once every plugin has
// set the server up, and that check refuses the canvas's addresses.
export function canvasPlugin(project: Project, agents?: Agents): Plugin {
  let changes: ReturnType<typeof resend> | undefined;

  return {
    name: "lienzo:canvas",

    // Vite sends the change once every plugin has handled it.
    hotUpdate: {
      order: "post",
      handler({ file }) {
        changes?.reported(file);
      },
    },

    configureServer: {
      order: "post",
      handler(dev) {
        const base = baseOf(dev);
        const client = `${dev.config.base}@vite/client`;
        changes = resend(dev);
        const { written } = changes;
        const answer = middleware({ ...project, base }, client, { written, agents });

        const handle: typeof answer = (request, response, next) => {
          // Vite sends the root of the server to the site, and Astro does not.
          if (request.url === "/" && base !== undefined && base !== "/") {
            response.writeHead(302, { Location: base });
            return void response.end();
          }

          reuseChanged(request, response);

          return answer(request, response, next);
        };

        return () => void dev.middlewares.stack.unshift({ route: "", handle });
      },
    },
  };
}
