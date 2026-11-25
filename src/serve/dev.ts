import path from "node:path";
import type { Project } from "../project/project.ts";
import { BASE } from "../protocol.ts";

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

// The message that asks the dev script to stop.
export const CLOSE = "lienzo:close";

// Where the pages come from: a Vite server `dev` creates from the project's
// config, or the project's own `dev` script.
export type Server = "config" | "script";

// A character that makes a script run more than one command.
const SHELL = /[;&|<>()`$]/;

// How `dev` serves a project, by its `dev` script. With none, Vite serves the
// project's index.html. Vite's own CLI creates its server where the preload
// cannot reach it, so `dev` creates that server instead, without the script's
// options. Any other script runs as it is.
export function serverOf(script: string | undefined): Server {
  if (script === undefined) return "config";

  const [command, ...rest] = script.trim().split(/\s+/);
  const first = rest[0] === "dev" || rest[0] === "serve" ? rest[1] : rest[0];
  const options = first === undefined || first.startsWith("-");
  const cli = command === "vite" && options && !SHELL.test(script);

  return cli ? "config" : "script";
}

async function devScriptOf(root: string): Promise<string | undefined> {
  const manifest = Bun.file(path.join(root, "package.json"));
  if (!(await manifest.exists())) return undefined;

  const { scripts } = (await manifest.json()) as { scripts?: Record<string, unknown> };
  const script = scripts?.dev;

  return typeof script === "string" ? script : undefined;
}

const PRELOAD = path.join(import.meta.dir, "preload.ts");
const VITE = path.join(import.meta.dir, "vite.ts");

// What runs in the project's root: Vite's server from the project's config, or
// the project's `dev` script.
const COMMANDS: Record<Server, string[]> = {
  config: ["bun", "--no-orphans", VITE],
  script: ["bun", "--bun", "run", "--no-orphans", "dev"],
};

// The server runs in the project's root, as `vite dev` does, because a
// framework's plugin resolves its peers from there. It runs under Bun with the
// preload that adds lienzo to every Vite server it creates.
async function serve(project: Project, server: Server, port?: number): Promise<Running> {
  const listening = Promise.withResolvers<string>();
  const options = [process.env.BUN_OPTIONS, `--preload=${PRELOAD}`].filter(Boolean).join(" ");

  const child = Bun.spawn(COMMANDS[server], {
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
    listening.reject(new Error(`the dev server exited with code ${code} before Vite listened`));
  });

  // A signal would end the server with an error code, which `bun run` prints.
  // A stopped server has no channel left to send on.
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) child.send(CLOSE);
    await child.exited;
  };

  const site = await listening.promise;

  return { site, canvas: new URL(BASE, site).href, exited: child.exited, close };
}

// Starts the project's dev server with lienzo added, without a change to its
// config.
export async function dev(project: Project, port?: number): Promise<Running> {
  return serve(project, serverOf(await devScriptOf(project.root)), port);
}
