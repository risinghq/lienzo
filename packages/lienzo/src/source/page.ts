import type { Stack } from "../project/detect.ts";
import { refuse, type Refusal } from "./refusal.ts";

export type NewFile = { ok: true; file: string; code: string };

const ROUTE = /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/;

function under(route: string): string {
  return route === "/" ? "" : route.slice(1);
}

function join(...parts: string[]): string {
  return parts.filter(Boolean).join("/");
}

// The page file a stack's router serves for a static route, with the markup a
// first edit starts from. `has` says whether a folder of the project exists,
// which picks the router a stack with two uses.
export function pageFile(
  stack: Stack,
  route: string,
  has: (folder: string) => boolean,
): NewFile | Refusal {
  if (!ROUTE.test(route)) {
    return refuse(`"${route}" is not a static route: use lowercase words joined by - and /`);
  }
  const path = under(route);

  switch (stack) {
    case "next": {
      const root = has("src/app") ? "src/app" : has("app") ? "app" : undefined;
      if (root) {
        return {
          ok: true,
          file: join(root, path, "page.tsx"),
          code: "export default function Page() {\n  return <main></main>;\n}\n",
        };
      }
      const pages = has("src/pages") ? "src/pages" : has("pages") ? "pages" : undefined;
      if (!pages) return refuse("the project has no app or pages folder to serve the route");

      return {
        ok: true,
        file: join(pages, path === "" ? "index" : path) + ".tsx",
        code: "export default function Page() {\n  return <main></main>;\n}\n",
      };
    }
    case "astro":
      return {
        ok: true,
        file: join("src/pages", path === "" ? "index" : path) + ".astro",
        code: "---\n---\n\n<main></main>\n",
      };
    case "nuxt":
      return {
        ok: true,
        file: join(has("app") ? "app/pages" : "pages", path === "" ? "index" : path) + ".vue",
        code: "<template>\n  <main></main>\n</template>\n",
      };
    case "sveltekit":
      return {
        ok: true,
        file: join("src/routes", path, "+page.svelte"),
        code: "<main></main>\n",
      };
    case "vite":
      return refuse("a Vite project has no file router: its routes are declared in code");
  }
}
