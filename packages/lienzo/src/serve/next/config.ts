import { fileURLToPath } from "node:url";
import type { Project } from "../../project/project.ts";
import { epochOf, shelfOf } from "../../project/shelf.ts";
import { PROJECT } from "../env.ts";
import type { Options } from "./loader.ts";

// Adds lienzo's loader to the config Next loads for its dev server, for
// Turbopack and for webpack, whichever the project runs. The project's own
// rules and webpack function stay and run after lienzo's loader.

const LOADER = fileURLToPath(new URL("./loader.js", import.meta.url));

// Next's name for the phase of `next dev`.
const DEVELOPMENT = "phase-development-server";

const SOURCES = ["*.jsx", "*.tsx"];

type Loaders = { condition?: unknown; loaders: unknown[]; as?: string };
type Conditions = { [condition: string]: Rule };
type Rule = false | Loaders | Conditions;
type Rules = Record<string, Rule | unknown[]>;

type WebpackConfig = {
  module: { rules: unknown[] };
};

type Webpack = (config: WebpackConfig, context: { isServer: boolean }) => WebpackConfig;

type Config = {
  turbopack?: { rules?: Rules };
  // Where the rules were before Next 15.3.
  experimental?: { turbo?: { rules?: Rules } };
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

// From Next 16 a glob takes a list of rules, each with its condition.
// `foreign` is Next's name for node_modules and its own internals.
function listed(held: Rule | unknown[] | undefined, root: string): unknown[] {
  const ours = [
    { condition: { all: [{ not: "foreign" }, "browser"] }, loaders: [loaderFor(root, true)] },
    {
      condition: { all: [{ not: "foreign" }, { not: "browser" }] },
      loaders: [loaderFor(root, false)],
    },
  ];

  return [...ours, ...(Array.isArray(held) ? held : held ? [held] : [])];
}

// Before Next 16 a glob takes one rule, with a rule in it for each condition.
// The last of a rule's loaders runs first. A rule of the project's own that
// has conditions stays alone, since two such rules cannot be joined.
function nested(held: Rule | unknown[] | undefined, root: string): Rule {
  const own = Array.isArray(held) ? { loaders: held } : held || { loaders: [] };
  if (!Array.isArray(own.loaders)) return own;

  const { loaders, ...rest } = own as Loaders;
  const ours = (usages: boolean) => ({ ...rest, loaders: [...loaders, loaderFor(root, usages)] });

  return { foreign: false, browser: ours(true), default: ours(false) };
}

function rulesWith(rules: Rules | undefined, root: string, major: number): Rules {
  const ruleFor = major >= 16 ? listed : nested;

  return {
    ...rules,
    ...Object.fromEntries(SOURCES.map((glob) => [glob, ruleFor(rules?.[glob], root)])),
  };
}

function withLoader(config: Config, root: string, version: string): Config {
  const [major = 0, minor = 0] = version.split(".").map(Number);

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

  // The trial Turbopack of Next 14 reads what a loader returns for a `.tsx`
  // file as plain JavaScript and fails, so its pages stay unmarked.
  if (major < 15) return { ...config, webpack };

  if (major === 15 && minor < 3) {
    const turbo = config.experimental?.turbo;
    const rules = rulesWith(turbo?.rules, root, major);

    return {
      ...config,
      experimental: { ...config.experimental, turbo: { ...turbo, rules } },
      webpack,
    };
  }

  const rules = rulesWith(config.turbopack?.rules, root, major);

  return { ...config, turbopack: { ...config.turbopack, rules }, webpack };
}

// Next caches the config it loads and hands it out again, so lienzo's copy is
// made anew from it each time rather than added to it.
export function withLienzo(loadConfig: LoadConfig, version: string): LoadConfig {
  const { root } = JSON.parse(process.env[PROJECT]!) as Project;

  return async (phase, ...rest) => {
    const config = await loadConfig(phase, ...rest);

    return phase === DEVELOPMENT ? withLoader(config, root, version) : config;
  };
}
