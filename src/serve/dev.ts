import path from "node:path";
import type { Project } from "../project/project.ts";
import { BASE } from "../protocol.ts";
import lienzo from "./plugin.ts";

type Vite = typeof import("vite");

// A dev server with lienzo added. `exited` settles when the server stops by
// itself, with its exit code.
export type Running = {
  site: string;
  canvas: string;
  exited: Promise<number>;
  close(): Promise<void>;
};

// What `dev` passes to a project's dev script, in its environment.
export const PROJECT = "LIENZO_PROJECT";
export const PORT = "LIENZO_PORT";

const PRELOAD = path.join(import.meta.dir, "preload.ts");

function running(site: string, exited: Promise<number>, close: () => Promise<void>): Running {
  return { site, canvas: new URL(BASE, site).href, exited, close };
}

// The project's own Vite runs its config, so its plugins meet the version
// they were written for. lienzo's copy serves a project that has none.
async function viteOf(root: string): Promise<Vite> {
  try {
    return (await import(Bun.resolveSync("vite", root))) as Vite;
  } catch {
    return await import("vite");
  }
}

// Vite serves the pages, from the project's config and its index.html.
async function fromConfig(project: Project, port?: number): Promise<Running> {
  const vite = await viteOf(project.root);

  const server = await vite.createServer({
    root: project.root,
    plugins: [lienzo(project)],
    server: port === undefined ? {} : { port },
  });
  await server.listen();

  const site = server.resolvedUrls?.local[0] ?? "";

  return running(site, new Promise(() => {}), () => server.close());
}

// The project's `dev` script renders the pages through a Vite server it
// creates. It runs under Bun with the preload that adds lienzo to that server.
async function fromScript(project: Project, port?: number): Promise<Running> {
  const listening = Promise.withResolvers<string>();
  const options = [process.env.BUN_OPTIONS, `--preload=${PRELOAD}`].filter(Boolean).join(" ");

  const child = Bun.spawn(["bun", "--bun", "run", "--no-orphans", "dev"], {
    cwd: project.root,
    env: {
      ...process.env,
      BUN_OPTIONS: options,
      [PROJECT]: JSON.stringify(project),
      ...(port === undefined ? {} : { [PORT]: String(port) }),
    },
    stdio: ["inherit", "inherit", "inherit"],
    ipc: (message: { site: string }) => listening.resolve(message.site),
  });

  void child.exited.then((code) => {
    listening.reject(new Error(`the dev script exited with code ${code} before Vite listened`));
  });

  const close = async () => {
    child.kill();
    await child.exited;
  };

  return running(await listening.promise, child.exited, close);
}

// Starts the project's dev server with lienzo added, without a change to its
// config. A project with an index.html gets Vite's own server. One without
// renders its pages in its `dev` script, which runs as it is.
export async function dev(project: Project, port?: number): Promise<Running> {
  const page = Bun.file(path.join(project.root, "index.html"));

  return (await page.exists()) ? fromConfig(project, port) : fromScript(project, port);
}
