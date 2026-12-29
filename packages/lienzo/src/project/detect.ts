import type { Config } from "./config.ts";

// Reads one file of the repository, or returns undefined when it has none.
// The CLI reads the disk and the edge reads the GitHub contents API, so both
// preselect from the same answer.
export type Read = (file: string) => Promise<string | undefined>;

export const STACKS = ["vite", "next", "astro", "nuxt", "sveltekit"] as const;
export type Stack = (typeof STACKS)[number];

// The package that names each stack, in the order a manifest is tested: a Next
// or Nuxt project also depends on packages a bare Vite one does.
const MARKERS: [Stack, string][] = [
  ["next", "next"],
  ["nuxt", "nuxt"],
  ["astro", "astro"],
  ["sveltekit", "@sveltejs/kit"],
  ["vite", "vite"],
];

const MANAGERS: [string, string][] = [
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["package-lock.json", "npm"],
];

// The folder a static build writes, which `lienzo snap` serves.
const OUTPUT: Record<Stack, string> = {
  vite: "dist",
  next: "out",
  astro: "dist",
  nuxt: ".output/public",
  sveltekit: "build",
};

// How many pages a first frame list holds. A person adds the rest.
const FIRST_FRAMES = 6;

export type Detected = {
  stack: Stack;
  manager: string | undefined;
  config: Pick<Config, "dev" | "build" | "output" | "frames">;
};

type Manifest = {
  scripts?: Record<string, unknown>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function manifestOf(text: string | undefined): Manifest | undefined {
  try {
    return text === undefined ? undefined : (JSON.parse(text) as Manifest);
  } catch {
    return undefined;
  }
}

// What a folder holds when it is an app of the stack and not a package that
// only depends on it, as lienzo's own does for its fixtures: a Nuxt
// dependency alone draws Nuxt's welcome page, which no source of the project
// states. Each pattern is relative to the folder.
const ENTRIES: Record<Stack, RegExp> = {
  next: /^(?:next\.config\.[cm]?[jt]s|(?:src\/)?(?:app|pages)\/.+)$/,
  nuxt: /^(?:nuxt\.config\.[cm]?[jt]s|(?:app\/)?(?:app\.vue|pages\/.+))$/,
  astro: /^(?:astro\.config\.[cm]?[jt]s|src\/pages\/.+)$/,
  sveltekit: /^(?:svelte\.config\.[cm]?[jt]s|src\/routes\/.+)$/,
  vite: /^(?:index\.html|vite\.config\.[cm]?[jt]s)$/,
};

function holds(root: string, paths: string[], stack: Stack): boolean {
  const prefix = root === "" ? "" : `${root}/`;

  return paths.some(
    (file) => file.startsWith(prefix) && ENTRIES[stack].test(file.slice(prefix.length)),
  );
}

export function stackNamed(manifestText: string | undefined): Stack | undefined {
  const manifest = manifestOf(manifestText);
  const needs = { ...manifest?.dependencies, ...manifest?.devDependencies };

  return MARKERS.find(([, name]) => name in needs)?.[0];
}

// The scripts a manifest names, one of which starts the dev server.
export const scriptsOf = (manifestText: string | undefined): string[] =>
  Object.keys(manifestOf(manifestText)?.scripts ?? {});

function stackOf(manifest: Manifest, root: string, paths: string[]): Stack | undefined {
  const needs = { ...manifest.dependencies, ...manifest.devDependencies };

  return MARKERS.find(([stack, name]) => name in needs && holds(root, paths, stack))?.[0];
}

const inside = (root: string, file: string) => (root === "" ? file : `${root}/${file}`);

// Every folder of the repository that holds a package.json with a stack
// lienzo knows, from the repository's file list. A folder under
// node_modules is never one. The shallowest comes first.
export async function folders(paths: string[], read: Read): Promise<string[]> {
  const roots = paths
    .filter((file) => !file.includes("node_modules/"))
    .filter((file) => file === "package.json" || file.endsWith("/package.json"))
    .map((file) => file.slice(0, -"package.json".length).replace(/\/$/, ""))
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));

  const known: string[] = [];
  for (const root of roots) {
    const manifest = manifestOf(await read(inside(root, "package.json")));
    if (manifest && stackOf(manifest, root, paths)) known.push(root);
  }

  return known;
}

// The pages a file router serves, as URL paths, static ones only: a route with
// a parameter has no page to draw until a person names one.
function routesOf(stack: Stack, root: string, paths: string[]): string[] {
  const patterns: Partial<Record<Stack, RegExp[]>> = {
    next: [/^(?:src\/)?app\/(.*?)\/?page\.[jt]sx?$/, /^(?:src\/)?pages\/(.+)\.[jt]sx?$/],
    astro: [/^src\/pages\/(.+)\.(?:astro|md|mdx)$/],
    nuxt: [/^(?:app\/)?pages\/(.+)\.vue$/],
    sveltekit: [/^src\/routes\/(.*?)\/?\+page\.svelte$/],
  };
  const matchers = patterns[stack];
  if (!matchers) return ["/"];

  const prefix = root === "" ? "" : `${root}/`;
  const routes = new Set<string>();
  for (const file of paths) {
    if (!file.startsWith(prefix)) continue;
    for (const matcher of matchers) {
      const found = matcher.exec(file.slice(prefix.length));
      if (!found) continue;

      const route = (found[1] ?? "")
        .split("/")
        .filter((part) => part !== "index" && !/^\(.*\)$/.test(part))
        .join("/");
      if (/[[\]$+_]/.test(route) || /(^|\/)(api|404)(\/|$)/.test(route)) continue;
      routes.add(`/${route}`);
    }
  }

  return [...routes].sort(
    (a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b),
  );
}

const idOf = (route: string) => (route === "/" ? "home" : route.slice(1).replaceAll("/", "-"));

const ASTRO_CONFIG = /^astro\.config\.[cm]?[jt]s$/;
const ALWAYS_SLASHED = /(?<!\/\/\s*)\btrailingSlash\s*:\s*["'`]always["'`]/;

// Whether the dev server answers `/docs/` and gives a 404 for `/docs`. Next
// redirects instead, so only Astro's setting matters.
async function needsSlash(root: string, paths: string[], read: Read): Promise<boolean> {
  const prefix = root === "" ? "" : `${root}/`;
  const file = paths.find(
    (path) => path.startsWith(prefix) && ASTRO_CONFIG.test(path.slice(prefix.length)),
  );

  return file !== undefined && ALWAYS_SLASHED.test((await read(file)) ?? "");
}

// The stack, package manager, commands, output folder and first frames of the
// project in `root` ("" for the repository's top), or undefined when no stack
// lienzo knows lives there. `paths` is every file of the repository.
export async function detect(
  root: string,
  paths: string[],
  read: Read,
): Promise<Detected | undefined> {
  const manifest = manifestOf(await read(inside(root, "package.json")));
  const stack = manifest && stackOf(manifest, root, paths);
  if (!manifest || !stack) return undefined;

  let manager: string | undefined;
  for (const [lock, name] of MANAGERS) {
    // A workspace keeps its one lockfile at the repository's top.
    if (paths.includes(inside(root, lock)) || paths.includes(lock)) {
      manager = name;
      break;
    }
  }

  const scripts = manifest.scripts ?? {};
  const build = stack === "nuxt" && "generate" in scripts ? "generate" : "build";
  const routes = routesOf(stack, root, paths);
  const slash = stack === "astro" && (await needsSlash(root, paths, read)) ? "/" : "";
  const frames = (routes.length > 0 ? routes : ["/"]).slice(0, FIRST_FRAMES).map((route) => ({
    id: idOf(route),
    path: route === "/" ? route : `${route}${slash}`,
    steps: [],
    width: 1280,
    height: 800,
  }));

  return { stack, manager, config: { dev: "dev", build, output: OUTPUT[stack], frames } };
}
