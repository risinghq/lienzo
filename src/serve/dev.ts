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
// config, the project's own `dev` script, or Nuxt's CLI for a project that
// depends on Nuxt, which often has no `dev` script of its own.
export type Server = "config" | "script" | "nuxt";

// A character that makes a script run more than one command.
const SHELL = /[;&|<>()`$]/;

// How `dev` serves a project, by its `dev` script and its dependencies. With
// no script, a Nuxt project gets Nuxt's own CLI and any other project gets a
// Vite server from its config. Vite's own CLI creates its server where the
// preload cannot reach it, so `dev` creates that server instead, without the
// script's options. `nuxt dev` forks a child the preload cannot report from,
// so `dev` runs Nuxt's CLI itself, unforked, also without the script's
// options. A script on another root, or with more than one command, runs as
// it is.
export function serverOf(script: string | undefined, needs: Record<string, string> = {}): Server {
  if (script === undefined) return "nuxt" in needs ? "nuxt" : "config";

  const [command, ...rest] = script.trim().split(/\s+/);
  const first = rest[0] === "dev" || rest[0] === "serve" ? rest[1] : rest[0];
  const options = (first === undefined || first.startsWith("-")) && !SHELL.test(script);
  if (command === "vite" && options) return "config";
  if (
    "nuxt" in needs &&
    (command === "nuxt" || command === "nuxi") &&
    rest[0] === "dev" &&
    options
  ) {
    return "nuxt";
  }

  return "script";
}

async function manifestOf(root: string): Promise<Record<string, unknown>> {
  const manifest = Bun.file(path.join(root, "package.json"));
  if (!(await manifest.exists())) return {};

  return (await manifest.json()) as Record<string, unknown>;
}

async function devScriptOf(root: string): Promise<string | undefined> {
  const { scripts } = (await manifestOf(root)) as { scripts?: Record<string, unknown> };
  const script = scripts?.dev;

  return typeof script === "string" ? script : undefined;
}

async function needsOf(root: string): Promise<Record<string, string>> {
  const manifest = (await manifestOf(root)) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  return { ...manifest.dependencies, ...manifest.devDependencies };
}

const PRELOAD = path.join(import.meta.dir, "preload.ts");
const VITE = path.join(import.meta.dir, "vite.ts");
const NUXT = path.join(import.meta.dir, "nuxt.ts");

// The entry of the Nuxt CLI the project's Nuxt depends on.
function nuxtCliOf(root: string): string {
  const nuxt = path.dirname(Bun.resolveSync("nuxt/package.json", root));

  return Bun.resolveSync("@nuxt/cli", nuxt);
}

// The nearest directory at or above the project whose manifest declares
// workspaces, or the project's root when none does.
async function workspaceOf(root: string, from = root): Promise<string> {
  if ("workspaces" in (await manifestOf(from))) return from;

  const parent = path.dirname(from);

  return parent === from ? root : workspaceOf(root, parent);
}

type Command = { command: string[]; cwd: string };

// What runs, and where: Vite's server from the project's config, or the
// project's `dev` script, in the project's root; or the project's Nuxt CLI
// through lienzo's entry, which adds the module that keeps the frame from
// showing a cached page. `bun run nuxt` would start the CLI without the IPC
// channel the preload reports on. The CLI runs unforked so the preload runs in
// the process that creates the Vite server. A Nuxt app in a monorepo runs from
// the workspace root with the app as Nuxt's root, as the monorepo's scripts
// run it, because its server code may resolve paths from the cwd.
async function commandOf(server: Server, root: string, port?: number): Promise<Command> {
  switch (server) {
    case "config":
      return { command: ["bun", "--no-orphans", VITE], cwd: root };
    case "nuxt": {
      const cwd = await workspaceOf(root);
      const command = ["bun", "--bun", "--no-orphans", NUXT, nuxtCliOf(root)];
      if (cwd !== root) command.push(path.relative(cwd, root));
      command.push("--no-fork", ...(port === undefined ? [] : ["--port", String(port)]));

      return { command, cwd };
    }
    case "script":
      return { command: ["bun", "--bun", "run", "--no-orphans", "dev"], cwd: root };
  }
}

// How long `dev` waits for the server to report its address.
const WAIT = 60_000;

// The server runs in the project's root, as `vite dev` does, because a
// framework's plugin resolves its peers from there; a Nuxt app in a monorepo
// is the exception `commandOf` names. It runs under Bun with the preload that
// adds lienzo to every Vite server it creates.
async function serve(
  project: Project,
  server: Server,
  port?: number,
  wait = WAIT,
): Promise<Running> {
  const listening = Promise.withResolvers<string>();
  const options = [process.env.BUN_OPTIONS, `--preload=${PRELOAD}`].filter(Boolean).join(" ");

  const { command, cwd } = await commandOf(server, project.root, port);
  const child = Bun.spawn(command, {
    cwd,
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
    listening.reject(new Error(`the dev server exited with code ${code} before serving ${BASE}`));
  });

  // `dev` never hangs: a server lienzo cannot reach within the bound fails
  // with what was missing, and the runaway process is stopped.
  const late = setTimeout(() => {
    listening.reject(new Error(`no server serving ${BASE} listened within ${wait / 1000}s`));
    child.kill();
  }, wait);
  const settle = () => clearTimeout(late);
  listening.promise.then(settle, settle);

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
export async function dev(project: Project, port?: number, wait = WAIT): Promise<Running> {
  const root = project.root;

  return serve(project, serverOf(await devScriptOf(root), await needsOf(root)), port, wait);
}
