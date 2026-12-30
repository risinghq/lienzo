import { existsSync } from "node:fs";
import path from "node:path";
import { manifestOf, needsOf, type Manifest } from "./project.ts";

// The packages that make a project one of a framework.
const FRAMEWORKS: Record<string, string[]> = {
  react: ["react", "react-dom"],
  preact: ["preact"],
  solid: ["solid-js", "@solidjs/web"],
  vue: ["vue", "nuxt"],
  svelte: ["svelte", "@sveltejs/kit"],
  astro: ["astro"],
};

// The framework a package belongs to, such as solid for `@solidjs/web`.
export const frameworkOf = (name: string) =>
  Object.keys(FRAMEWORKS).find((framework) => FRAMEWORKS[framework]!.includes(name));

// The package a specifier names: `@acme/ui` in `@acme/ui/button`. Nothing for a
// path.
export const packageOf = (specifier: string) =>
  /^(@[^/.][^/]*\/[^/]+|[^@/.#][^/]*)/.exec(specifier)?.[0];

// Where a package is installed for a folder, in it or in one above.
export function folderOf(name: string, from: string): string | undefined {
  const folder = path.join(from, "node_modules", name);
  if (existsSync(folder)) return folder;

  const parent = path.dirname(from);

  return parent === from ? undefined : folderOf(name, parent);
}

// A package a project can take components from, and the modules it lets others
// import.
export type Installed = { name: string; specifiers: string[] };

const targetsIn = (value: unknown): string[] => {
  if (typeof value === "string") return [value];

  return value && typeof value === "object" ? Object.values(value).flatMap(targetsIn) : [];
};

const CODE = /\.([cm]?[jt]sx?|vue|svelte|astro)$/;

// What `*` stands for in a target such as `./src/*.tsx`.
async function starsIn(folder: string, target: string): Promise<string[]> {
  const [before = "", after = ""] = target.replace(/^\.\//, "").split("*");
  const files = await Array.fromAsync(new Bun.Glob(`${before}**/*${after}`).scan({ cwd: folder }));

  return files
    .filter((file) => CODE.test(file) && !file.includes("node_modules/"))
    .map((file) => file.slice(before.length, file.length - after.length));
}

async function subpathsOf(folder: string, exports: unknown): Promise<string[]> {
  const isMap = Object.keys(Object(exports)).some((key) => key.startsWith("."));
  if (typeof exports !== "object" || !isMap) return ["."];

  const found = Object.entries(exports as object).map(async ([subpath, value]) => {
    const targets = targetsIn(value);
    if (!subpath.includes("*")) return targets.some((one) => CODE.test(one)) ? [subpath] : [];

    const stars = await Promise.all(targets.map((target) => starsIn(folder, target)));
    return stars.flat().map((star) => subpath.replace("*", star));
  });

  return [...new Set((await Promise.all(found)).flat())];
}

// A package that has a build for each framework names them in its paths, such
// as `./react/button`.
function isFor(subpath: string, frameworks: Set<string>): boolean {
  const named = subpath.split("/").find((part) => part in FRAMEWORKS);

  return named === undefined || frameworks.has(named);
}

// The frameworks a project depends on.
export async function frameworksOf(root: string): Promise<Set<string>> {
  const needs = Object.keys(needsOf(await manifestOf(root)));

  return new Set(needs.flatMap((name) => frameworkOf(name) ?? []));
}

// The packages the project depends on that are written for its framework.
export async function installedIn(root: string): Promise<Installed[]> {
  const needs = Object.keys(needsOf(await manifestOf(root)));
  const frameworks = await frameworksOf(root);
  const isOurs = (name: string) => {
    const framework = frameworkOf(name);

    return framework !== undefined && frameworks.has(framework);
  };

  const read = async (name: string): Promise<Installed[]> => {
    const folder = frameworkOf(name) ? undefined : folderOf(name, root);
    if (!folder) return [];

    const manifest: Manifest = await manifestOf(folder);
    const builtOn = { ...manifest.dependencies, ...manifest.peerDependencies };
    if (!Object.keys(builtOn).some(isOurs)) return [];

    const subpaths = await subpathsOf(folder, manifest.exports);
    const specifiers = subpaths
      .filter((subpath) => isFor(subpath, frameworks))
      .map((subpath) => name + subpath.slice(1));

    return [{ name, specifiers }];
  };

  return (await Promise.all(needs.sort().map(read))).flat();
}
