import path from "node:path";
import { ResolverFactory } from "oxc-resolver";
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
};

// The project's modules as one command reads them, each parsed once.
export function modulesOf(project: Project): Modules {
  const parsed = new Map<string, Promise<Module>>();
  const resolver = new ResolverFactory({
    tsconfig: "auto",
    extensions: [".tsx", ".ts", ".jsx", ".js", ".mjs"],
    // TypeScript lets an import name the file it compiles to.
    extensionAlias: { ".js": [".ts", ".tsx", ".js"], ".jsx": [".tsx", ".jsx"] },
    conditionNames: ["import", "browser", "development", "default"],
  });

  async function locate(file: string, specifier: string) {
    const from = path.join(project.root, file);
    const { path: found } = await resolver.resolveFileAsync(from, specifier);
    if (!found || found.includes("/node_modules/")) return undefined;

    const next = path.relative(project.root, found).split(path.sep).join("/");

    return next.startsWith("..") ? undefined : next;
  }

  async function resolve(file: string, specifier: string) {
    const found = await locate(file, specifier);

    return found && SCRIPT.test(found) ? found : undefined;
  }

  async function load(file: string): Promise<Module> {
    const { source } = await read(project, file);

    return {
      file,
      source,
      ...readModule(file, source),
      async open(specifier) {
        const next = await resolve(file, specifier);
        return next === undefined ? undefined : open(next);
      },
    };
  }

  function open(file: string) {
    const held = parsed.get(file) ?? load(file);
    parsed.set(file, held);

    return held;
  }

  return { open, resolve, locate };
}
