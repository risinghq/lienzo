import { plugin } from "bun";
import type { InlineConfig, ViteDevServer } from "vite";
import type { Project } from "../project/project.ts";
import { CLOSE, PORT, PROJECT } from "./dev.ts";
import lienzo from "./plugin.ts";

// Loaded with `bun --preload` into the process that serves a project's pages:
// the project's own dev script, or lienzo's `vite.ts`. Every Vite server it
// creates gets lienzo's plugin, and tells `dev` its address once it listens.
// When `dev` closes, the process closes those servers and exits cleanly.

type Vite = typeof import("vite");

const servers = new Set<ViteDevServer>();

process.on("message", (message) => {
  if (message !== CLOSE) return;

  void Promise.all([...servers].map((server) => server.close())).then(() => process.exit(0));
});

// The entry of any copy of Vite, so the project's own copy is the one wrapped.
const ENTRY = /[\\/]node_modules[\\/]vite[\\/]dist[\\/]node[\\/]index\.js$/;

export async function createServer(vite: Vite, config: InlineConfig = {}) {
  const project = JSON.parse(process.env[PROJECT]!) as Project;
  const port = process.env[PORT];

  const server = await vite.createServer({
    ...config,
    plugins: [...(config.plugins ?? []), lienzo(project)],
    server:
      port === undefined
        ? config.server
        : { ...config.server, port: Number(port), strictPort: true },
  });

  servers.add(server);

  server.httpServer?.once("listening", () => {
    const address = server.httpServer!.address();
    const at = typeof address === "object" && address ? address.port : port;

    process.send?.({ site: `http://localhost:${at}/` });
  });

  return server;
}

// The module the script imports as `vite`: Vite itself, with `createServer`
// replaced. A query makes the import inside it load the real file, which this
// filter does not match.
function wrapper(entry: string): string {
  const real = JSON.stringify(`${entry}?lienzo`);

  return [
    `export * from ${real};`,
    `import * as vite from ${real};`,
    `import { createServer as withLienzo } from ${JSON.stringify(import.meta.path)};`,
    `export const createServer = (config) => withLienzo(vite, config);`,
  ].join("\n");
}

plugin({
  name: "lienzo",
  setup(build) {
    build.onLoad({ filter: ENTRY }, ({ path }) => ({ loader: "js", contents: wrapper(path) }));
  },
});
