import type { Stack } from "../source/stack.ts";

// Reads one file of the repository, or returns undefined when it has none.
// The CLI reads the disk and the edge reads the GitHub contents API, so both
// preselect from the same answer.
export type Read = (file: string) => Promise<string | undefined>;

// One page a file router serves. A part of `path` in brackets, as in
// `/house/[id]`, is a parameter, so the page has no address until it has a
// value.
export type Route = { path: string; file: string };

// The folders a router reads its pages from, and the files in them that are
// one. The first group is the page's address.
type Router = { folders: string[]; page: RegExp };

const ROUTERS: Record<Stack, Router[]> = {
  next: [
    { folders: ["src/app", "app"], page: /^(?:(.*)\/)?page\.(?:[jt]sx?|mdx?)$/ },
    { folders: ["src/pages", "pages"], page: /^(.+)\.[jt]sx?$/ },
  ],
  astro: [{ folders: ["src/pages"], page: /^(.+)\.(?:astro|mdx?)$/ }],
  nuxt: [{ folders: ["app/pages", "pages"], page: /^(.+)\.vue$/ }],
  sveltekit: [{ folders: ["src/routes"], page: /^(?:(.*)\/)?\+page(?:@.*)?\.svelte$/ }],
  // Its routes are declared in code.
  vite: [],
};

export const routerFolders = (stack: Stack): string[] =>
  ROUTERS[stack].flatMap(({ folders }) => folders);

// A file of the project in `root`, which is "" at the repository's top.
export const inside = (root: string, file: string) => (root === "" ? file : `${root}/${file}`);

// Folders that only group files: `(shop)`, and an optional parameter, whose
// page also answers without it.
const isSilent = (part: string) => part === "index" || /^(?:\(.*\)|\[\[.*\]\])$/.test(part);

// `_private` files, `@slot` pages and `(.)intercepted` ones are drawn inside
// another page.
const isInner = (part: string) => /^(?:_|@|\(\.)/.test(part);

function addressOf(route: string): string | undefined {
  const parts = route.split("/").filter(Boolean);
  if (parts.some(isInner)) return undefined;

  const shown = parts.filter((part) => !isSilent(part));
  const isPage = shown[0] !== "api" && !/^(?:404|500)$/.test(shown.join("/"));

  return isPage ? `/${shown.join("/")}` : undefined;
}

const ASTRO_CONFIG = /^astro\.config\.[cm]?[jt]s$/;
const ALWAYS_SLASHED = /(?<!\/\/\s*)\btrailingSlash\s*:\s*["'`]always["'`]/;

// Whether the dev server answers `/docs/` and gives a 404 for `/docs`. Next
// redirects instead, so only Astro's setting matters.
async function needsSlash(root: string, paths: string[], read: Read): Promise<boolean> {
  const start = inside(root, "");
  const file = paths.find(
    (path) => path.startsWith(start) && ASTRO_CONFIG.test(path.slice(start.length)),
  );

  return file !== undefined && ALWAYS_SLASHED.test((await read(file)) ?? "");
}

export const isParameterized = (path: string) => path.includes("[");

// The pages the project in `root` serves from files, the shallowest first.
// `paths` holds at least the files at the top of `root` and in its router's
// folders, and a page's file is one of them.
export async function routesOf(
  stack: Stack,
  root: string,
  paths: string[],
  read: Read,
): Promise<Route[]> {
  const slash = stack === "astro" && (await needsSlash(root, paths, read)) ? "/" : "";
  const files = new Map<string, string>();

  for (const { folders, page } of ROUTERS[stack]) {
    for (const folder of folders) {
      const start = inside(root, `${folder}/`);

      for (const file of paths) {
        const found = file.startsWith(start) ? page.exec(file.slice(start.length)) : null;
        const address = found && addressOf(found[1] ?? "");
        if (address && !files.has(address)) files.set(address, file);
      }
    }
  }

  return [...files]
    .map(([address, file]) => ({ path: address === "/" ? address : address + slash, file }))
    .sort(
      (a, b) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path),
    );
}
