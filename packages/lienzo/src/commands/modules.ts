import path from "node:path";
import { ResolverFactory } from "oxc-resolver";
import { frameworkOf, packageOf } from "../project/installed.ts";
import type { Project } from "../project/project.ts";
import { readModule, type Module } from "../source/component.ts";
import { read } from "./file.ts";

const SCRIPT = /\.([cm]?[jt]sx?|vue|svelte|astro)$/;

export type Modules = {
  open(file: string): Promise<Module>;

  // The project's module a specifier names in a file. Nothing for one outside
  // the project, or in node_modules.
  resolve(file: string, specifier: string): Promise<string | undefined>;

  // The same for any file, such as a stylesheet or a picture.
  locate(file: string, specifier: string): Promise<string | undefined>;

  // What an installed package says of a module it exports, such as
  // `@acme/ui/button`: its types, or its source where it ships that. To read
  // only, and its `file` is an absolute path.
  installed(specifier: string): Promise<Module | undefined>;
};

const RESOLVING = {
  extensions: [".tsx", ".ts", ".jsx", ".js", ".mjs"],
  // TypeScript lets an import name the file it compiles to.
  extensionAlias: { ".js": [".ts", ".tsx", ".js"], ".jsx": [".tsx", ".jsx"] },
  conditionNames: ["import", "browser", "development", "default"],
};

// A package can ship its types, its source or both.
const DECLARING = {
  extensions: [".d.ts", ...RESOLVING.extensions],
  extensionAlias: {
    ".js": [".d.ts", ".ts", ".tsx", ".js"],
    ".mjs": [".d.mts", ".mts", ".mjs"],
    ".jsx": [".d.ts", ".tsx", ".jsx"],
  },
  conditionNames: ["types", "solid", "svelte", ...RESOLVING.conditionNames],
  mainFields: ["types", "typings", "module", "main"],
};

const DECLARES = /\.([cm]?tsx?|jsx|vue|svelte|astro)$/;

// The project's modules as one command reads them, each parsed once.
export function modulesOf(project: Project): Modules {
  const parsed = new Map<string, Promise<Module>>();
  const resolver = new ResolverFactory({ tsconfig: "auto", ...RESOLVING });
  const declaring = new ResolverFactory(DECLARING);

  async function locate(file: string, specifier: string) {
    const from = path.resolve(project.root, file);
    const { path: found } = await resolver.resolveFileAsync(from, specifier);
    if (!found || found.includes("/node_modules/")) return undefined;

    const next = path.relative(project.root, found).split(path.sep).join("/");

    return next.startsWith("..") ? undefined : next;
  }

  async function resolve(file: string, specifier: string) {
    const found = await locate(file, specifier);

    return found && SCRIPT.test(found) ? found : undefined;
  }

  // The file that declares what a package exports. The types of a framework
  // itself say what every element takes, not what this component adds.
  async function declaredIn(from: string, specifier: string) {
    const name = packageOf(specifier);
    if (name && frameworkOf(name)) return undefined;

    const { path: found } = await declaring.resolveFileAsync(from, specifier);

    return found && DECLARES.test(found) ? found : undefined;
  }

  async function installed(specifier: string) {
    if (!packageOf(specifier)) return undefined;
    const found = await declaredIn(path.join(project.root, "package.json"), specifier);

    return found === undefined ? undefined : open(found);
  }

  async function load(file: string): Promise<Module> {
    const isOurs = !path.isAbsolute(file);
    const source = isOurs ? (await read(project, file)).source : await Bun.file(file).text();

    return {
      file,
      source,
      ...readModule(file, source),
      async open(specifier) {
        const next =
          (isOurs && (await resolve(file, specifier))) ||
          (await declaredIn(path.resolve(project.root, file), specifier));
        return next ? open(next) : undefined;
      },
    };
  }

  function open(file: string) {
    const held = parsed.get(file) ?? load(file);
    parsed.set(file, held);

    return held;
  }

  return { open, resolve, locate, installed };
}
