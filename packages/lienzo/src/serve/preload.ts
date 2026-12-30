import { plugin } from "bun";
import http from "node:http";
import type { InlineConfig, ViteDevServer } from "vite";
import { unpacked } from "../project/project.ts";
import { API, type ProjectInfo } from "../protocol.ts";
import { agentsOfDev } from "./agents-channel.ts";
import { BUILD, CLOSE, PORT, PROJECT } from "./env.ts";
import { linkedStyles } from "./linked-styles.ts";
import lienzo from "./plugin.ts";
import { react18 } from "./react18.ts";
import { solid } from "./solid.ts";

// Loaded with `bun --preload` into the process that serves a project's pages:
// the project's own dev script, or lienzo's `vite.ts`. Every Vite server it
// creates gets lienzo's plugin, and the HTTP server that serves the plugin's
// API tells `dev` its address.
// When `dev` closes, the process closes those servers and exits cleanly.

type Vite = typeof import("vite");

const servers = new Set<ViteDevServer>();
const agents = process.env[BUILD] ? undefined : agentsOfDev();

// How long the servers get to close before the process exits anyway. One of
// the two Vite servers Nuxt creates never resolves `close()`.
const CLOSING = 2_000;

process.on("message", (message) => {
  if (message !== CLOSE) return;

  const closed = Promise.all([...servers].map((server) => server.close()));
  void Promise.race([closed, Bun.sleep(CLOSING)]).then(() => process.exit(0));
});

// The address `dev` prints comes from the HTTP server that answers lienzo's
// API, not from Vite: a Vite server in middleware mode, as Nuxt's is, has no
// `httpServer`, and the server that listens may be the framework's own.
const listen = http.Server.prototype.listen;

if (!process.env[BUILD]) {
  http.Server.prototype.listen = function (this: http.Server, ...args: Parameters<typeof listen>) {
    this.once("listening", () => void report(this));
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
// closes, and `dev` stops a process that never answers in its bound.
async function report(server: http.Server) {
  const address = server.address();
  if (typeof address !== "object" || !address) return;

  const site = `http://localhost:${address.port}/`;
  const api = new URL(`${API}project`, site);

  while (server.listening) {
    if (await answers(api)) return void process.send?.({ site });

    await Bun.sleep(250);
  }
}

// The entry of any copy of Vite, so the project's own copy is the one wrapped.
const ENTRY = /[\\/]node_modules[\\/]vite[\\/]dist[\\/]node[\\/]index\.js$/;

export async function createServer(vite: Vite, config: InlineConfig = {}) {
  const project = unpacked(process.env[PROJECT]!);
  const port = process.env[PORT];

  const server = await vite.createServer({
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      lienzo(project, { agents }),
      linkedStyles(),
      react18(),
      solid(),
    ],
    server:
      port === undefined
        ? config.server
        : { ...config.server, port: Number(port), strictPort: true },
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
    `export const createServer = (config) => withLienzo(vite, config);`,
  ].join("\n");
}

// Vite's `vite build` command imports `createBuilder` from an inner chunk, not
// from the entry, so the entry's wrapper never sees it. This rebinds that one
// import in the CLI module to the stamping version.
const CLI = /[\\/]node_modules[\\/]vite[\\/]dist[\\/]node[\\/]cli\.js$/;
const CLI_IMPORT = /\b(\w+) as createBuilder\b/;

function cli(source: string): string {
  if (!CLI_IMPORT.test(source))
    throw new Error("lienzo build: Vite's CLI no longer imports createBuilder as expected");

  const here = JSON.stringify(import.meta.path);

  return [
    `import { stamped as lienzoStamped } from ${here};`,
    `const createBuilder = (config, ...rest) => lienzoCreateBuilder(lienzoStamped(config), ...rest);`,
    source.replace(CLI_IMPORT, "$1 as lienzoCreateBuilder"),
  ].join("\n");
}

plugin({
  name: "lienzo",
  setup(build) {
    build.onLoad({ filter: ENTRY }, ({ path }) => ({ loader: "js", contents: wrapper(path) }));
    if (process.env[BUILD]) {
      build.onLoad({ filter: CLI }, async ({ path }) => ({
        loader: "js",
        contents: cli(await Bun.file(path).text()),
      }));
    }
  },
});
