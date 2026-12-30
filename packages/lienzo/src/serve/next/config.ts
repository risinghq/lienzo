import { fileURLToPath } from "node:url";
import type { Project } from "../../project/project.ts";
import { epochOf, shelfOf } from "../../project/shelf.ts";
import { PROJECT } from "../env.ts";
import type { Options } from "./loader.ts";

// Adds lienzo's loader to the config Next loads for its dev server, for
// Turbopack and for webpack, whichever the project runs. The project's own
// rules and webpack function stay and run after lienzo's loader.

const LOADER = fileURLToPath(new URL("./loader.ts", import.meta.url));

// Next's name for the phase of `next dev`.
const DEVELOPMENT = "phase-development-server";

const SOURCES = ["*.jsx", "*.tsx"];

type Rule = { condition?: unknown; loaders: unknown[] };

type WebpackConfig = {
  module: { rules: unknown[] };
};

type Webpack = (config: WebpackConfig, context: { isServer: boolean }) => WebpackConfig;

type Config = {
  turbopack?: { rules?: Record<string, Rule | unknown[]> };
  webpack?: Webpack | null;
};

type LoadConfig = (phase: string, ...rest: unknown[]) => Promise<Config>;

// Only what the browser runs marks its components. React warns of a symbol on
// the props a server component hands to a client one.
function loaderFor(root: string, usages: boolean) {
  const elements = shelfOf(root);
  const options: Options = { root, usages, elements, epoch: epochOf(elements) };

  return { loader: LOADER, options };
}

function withLoader(config: Config, root: string): Config {
  const rules = { ...config.turbopack?.rules };

  // `foreign` is Next's name for node_modules and its own internals.
  const ours: Rule[] = [
    { condition: { all: [{ not: "foreign" }, "browser"] }, loaders: [loaderFor(root, true)] },
    {
      condition: { all: [{ not: "foreign" }, { not: "browser" }] },
      loaders: [loaderFor(root, false)],
    },
  ];
  for (const glob of SOURCES) {
    const held = rules[glob] ?? [];
    rules[glob] = [...ours, ...(Array.isArray(held) ? held : [held])];
  }

  const webpack: Webpack = (webpackConfig, context) => {
    const out = config.webpack ? config.webpack(webpackConfig, context) : webpackConfig;
    out.module.rules.unshift({
      test: /\.[jt]sx$/,
      exclude: /[\\/]node_modules[\\/]/,
      enforce: "pre",
      use: [loaderFor(root, !context.isServer)],
    });

    return out;
  };

  return { ...config, turbopack: { ...config.turbopack, rules }, webpack };
}

// Next caches the config it loads and hands it out again, so lienzo's copy is
// made anew from it each time rather than added to it.
export function withLienzo(loadConfig: LoadConfig): LoadConfig {
  const { root } = JSON.parse(process.env[PROJECT]!) as Project;

  return async (phase, ...rest) => {
    const config = await loadConfig(phase, ...rest);

    return phase === DEVELOPMENT ? withLoader(config, root) : config;
  };
}
