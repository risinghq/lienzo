import { plugin } from "bun";
import http from "node:http";
import type { InlineConfig, ViteDevServer } from "vite";
import { unpacked } from "../project/project.ts";
import { API, type ProjectInfo } from "../protocol.ts";
import { astroStyles } from "./astro-styles.ts";
import { connectionTo } from "./channel.ts";
import { componentMeta } from "./component-meta.ts";
import { addBridge } from "./early.ts";
import { BUILD, DEV, PORT, PROJECT } from "./env.ts";
import { allowFraming } from "./framing.ts";
import { linkedStyles } from "./linked-styles.ts";
import lienzo from "./plugin.ts";
import { react18 } from "./react18.ts";
import { solid } from "./solid.ts";

// Loaded with `bun --preload` into every Bun process of the project's dev
// script, or into lienzo's `vite.ts`. Each Vite server such a process creates
// gets lienzo's plugin, and the HTTP server that serves the plugin's API tells
// `dev` its address. When `dev` closes, the process closes those servers and
// exits cleanly.

type Vite = typeof import("vite");

const servers = new Set<ViteDevServer>();

// How long the servers get to close before the process exits anyway. One of
// the two Vite servers Nuxt creates never resolves `close()`.
const CLOSING = 2_000;

function stop() {
  const closed = Promise.all([...servers].map((server) => server.close()));
  void Promise.race([closed, Bun.sleep(CLOSING)]).then(() => process.exit(0));
}

const address = process.env[DEV];
const dev = address === undefined ? undefined : connectionTo(address, stop);

// The address `dev` prints comes from the HTTP server that answers lienzo's
// API, not from Vite: a Vite server in middleware mode, as Nuxt's is, has no
// `httpServer`, and the server that listens may be the framework's own.
const listen = http.Server.prototype.listen;

if (dev) {
  http.Server.prototype.listen = function (this: http.Server, ...args: Parameters<typeof listen>) {
    this.once("listening", () => void report(this));
    this.prependListener("request", (request, response) => {
      if (servers.size === 0) return;

      allowFraming(response);
      addBridge(request, response);
    });
    return listen.apply(this, args);
  } as typeof listen;
}

async function answers(api: URL): Promise<boolean> {
  try {
    const response = await fetch(api);
    if (!response.ok) return false;

    const info = (await response.json()) as Partial<ProjectInfo>;
    return typeof info.classAttribute === "string";
  } catch {
    return false;
  }
}

// A framework may listen before it mounts Vite's middleware: Nuxt shows a
// loading page while it builds. So the server is asked until it answers or
// closes. In a process without Vite it is the project's own, and is left alone.
async function report(server: http.Server) {
  const address = server.address();
  if (typeof address !== "object" || !address) return;

  const site = `http://localhost:${address.port}/`;
  const api = new URL(`${API}project`, site);

  while (server.listening) {
    if (servers.size > 0 && (await answers(api))) return dev?.tellSite(site);

    await Bun.sleep(250);
  }
}

// Any copy of Vite, so the project's own copy is the one wrapped. Vite+ ships
// Vite inside its core package.
const VITE = String.raw`[\\/]node_modules[\\/](?:vite[\\/]dist|@voidzero-dev[\\/]vite-plus-core[\\/]dist[\\/]vite)[\\/]node[\\/]`;
const ENTRY = new RegExp(`${VITE}index\\.js$`);
const CLI = new RegExp(`${VITE}cli\\.js$`);

export async function createServer(create: Vite["createServer"], config: InlineConfig = {}) {
  const project = unpacked(process.env[PROJECT]!);
  const port = process.env[PORT];

  const server = await create({
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      lienzo(project, { agents: dev?.agents }),
      linkedStyles(),
      astroStyles(),
      react18(),
      componentMeta(),
      solid(),
    ],
    // `dev` prints the canvas's address, which is the one to open.
    server: {
      ...config.server,
      open: false,
      ...(port === undefined ? {} : { port: Number(port), strictPort: true }),
    },
  });

  // Astro listens on the port of its own config, 4321 unless set, which Vite
  // takes over the one above.
  if (port !== undefined) {
    const { listen: listenOn } = server;
    server.listen = (_, isRestart) => listenOn(Number(port), isRestart);
  }
  servers.add(server);

  return server;
}

// Adds the stamping plugin to a build's config. Vite's CLI builds through
// `createBuilder`, and a script may call `build` itself.
export function stamped(config: InlineConfig = {}): InlineConfig {
  const project = unpacked(process.env[PROJECT]!);

  return { ...config, plugins: [...(config.plugins ?? []), lienzo(project, { build: true })] };
}

export const build = (vite: Vite, config?: InlineConfig) => vite.build(stamped(config));

export const createBuilder = (
  vite: Vite,
  config?: InlineConfig,
  ...rest: unknown[]
): ReturnType<Vite["createBuilder"]> =>
  (vite.createBuilder as (...args: unknown[]) => ReturnType<Vite["createBuilder"]>)(
    stamped(config),
    ...rest,
  );

// The module the script imports as `vite`: Vite itself, with the function that
// starts the work this process does replaced. A query makes the import inside
// it load the real file, which this filter does not match.
function wrapper(entry: string): string {
  const real = JSON.stringify(`${entry}?lienzo`);
  const here = JSON.stringify(import.meta.path);

  if (process.env[BUILD]) {
    return [
      `export * from ${real};`,
      `import * as vite from ${real};`,
      `import { build as b, createBuilder as c } from ${here};`,
      `export const build = (config) => b(vite, config);`,
      `export const createBuilder = (config, ...rest) => c(vite, config, ...rest);`,
    ].join("\n");
  }

  return [
    `export * from ${real};`,
    `import * as vite from ${real};`,
    `import { createServer as withLienzo } from ${here};`,
    `export const createServer = (config) => withLienzo(vite.createServer, config);`,
  ].join("\n");
}

// Vite's own command imports what it runs from inner chunks, not from the entry,
// so the entry's wrapper never sees it. These rebind that one import in the CLI
// module: `createServer` to serve, and `createBuilder` to build.
const SERVE_IMPORT = /\bconst \{ createServer \} = (await import\([^;]*);/;
const BUILD_IMPORT = /\b(\w+) as createBuilder\b/;

function servingCli(source: string): string {
  if (!SERVE_IMPORT.test(source))
    throw new Error("lienzo: Vite's CLI no longer imports createServer as expected");

  const here = JSON.stringify(import.meta.path);

  return [
    `import { createServer as withLienzo } from ${here};`,
    source.replace(
      SERVE_IMPORT,
      "const vite = $1; const createServer = (config) => withLienzo(vite.createServer, config);",
    ),
  ].join("\n");
}

function buildingCli(source: string): string {
  if (!BUILD_IMPORT.test(source))
    throw new Error("lienzo build: Vite's CLI no longer imports createBuilder as expected");

  const here = JSON.stringify(import.meta.path);

  return [
    `import { stamped as lienzoStamped } from ${here};`,
    `const createBuilder = (config, ...rest) => lienzoCreateBuilder(lienzoStamped(config), ...rest);`,
    source.replace(BUILD_IMPORT, "$1 as lienzoCreateBuilder"),
  ].join("\n");
}

plugin({
  name: "lienzo",
  setup(build) {
    build.onLoad({ filter: ENTRY }, ({ path }) => ({ loader: "js", contents: wrapper(path) }));
    const cli = process.env[BUILD] ? buildingCli : servingCli;
    build.onLoad({ filter: CLI }, async ({ path }) => ({
      loader: "js",
      contents: cli(await Bun.file(path).text()),
    }));
  },
});
