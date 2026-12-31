import type { Subprocess } from "bun";
import http from "node:http";
import path from "node:path";
import { runner, type Agents, type Runner } from "../attend/runner.ts";
import { CONFIG } from "../project/config.ts";
import { packed, type Project } from "../project/project.ts";
import { loadConfig } from "../project/settings.ts";
import { BASE } from "../protocol.ts";
import { answerFor, type AgentsQuestion } from "./agents-channel.ts";
import { CANVAS, CLOSE, OWN_VITE, PORT, PROJECT } from "./env.ts";
import { middleware } from "./middleware.ts";
import { announce, ensureVacant } from "./running.ts";

// A dev server with lienzo added. `exited` settles when the server has stopped
// and its agent with it, with the server's exit code.
export type Running = {
  site: string;
  canvas: string;
  agents: Runner;
  exited: Promise<number>;
  close(): Promise<void>;
};

// Where the pages come from: a Vite server `dev` creates from the project's
// config, the project's own `dev` script, Nuxt's CLI for a project that
// depends on Nuxt, which often has no `dev` script of its own, or Next's CLI
// for a project that depends on Next.
export type Server = "config" | "script" | "nuxt" | "next";

// A character that makes a script run more than one command.
const SHELL = /[;&|<>()`$]/;

// `next dev` anywhere in a script, and one that is nothing else.
const NEXT_DEV = /(?:^|\s)next\s+dev(?:\s|$)/;
const ONLY_NEXT_DEV = /^next\s+dev(?:\s+-[^;&|<>()`$]*)?$/;

// `astro dev` as the last command of a script, whatever env or command stands
// before it.
const LAST_ASTRO_DEV = /(?:^|[\s;&|])astro\s+dev(?:\s+[^;&|<>()`$]*)?$/;

// How `dev` serves a project, by its `dev` script and its dependencies. With
// no script, a Nuxt or Next project gets its framework's CLI and any other
// project gets a Vite server from its config. Vite's own CLI creates its
// server where the preload cannot reach it, so `dev` creates that server
// instead, without the script's options. `nuxt dev` forks a child the preload
// cannot report from, so `dev` runs Nuxt's CLI itself, unforked, also without
// the script's options. Next runs no Vite, so `next dev` runs under Node with
// its options and lienzo's hook, which also reaches a `next dev` among other
// commands. Any other script on another root, or with more than one command,
// runs as it is.
export function serverOf(script: string | undefined, needs: Record<string, string> = {}): Server {
  if (script === undefined) {
    if ("nuxt" in needs) return "nuxt";
    return "next" in needs ? "next" : "config";
  }

  const [command, ...rest] = script.trim().split(/\s+/);
  const first = rest[0] === "dev" || rest[0] === "serve" ? rest[1] : rest[0];
  const options = (first === undefined || first.startsWith("-")) && !SHELL.test(script);
  if (command === "vite" && options) return "config";

  const dev = rest[0] === "dev" && options;
  if ("nuxt" in needs && (command === "nuxt" || command === "nuxi") && dev) return "nuxt";
  if ("next" in needs && NEXT_DEV.test(script)) return "next";

  return "script";
}

async function manifestOf(root: string): Promise<Record<string, unknown>> {
  const manifest = Bun.file(path.join(root, "package.json"));
  if (!(await manifest.exists())) return {};

  return (await manifest.json()) as Record<string, unknown>;
}

async function scriptOf(root: string, name: string): Promise<string | undefined> {
  const { scripts } = (await manifestOf(root)) as { scripts?: Record<string, unknown> };
  const script = scripts?.[name];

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
const HOOK = path.resolve(import.meta.dir, "../../dist/next/hook.js");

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

// The script `dev` serves, by name and by its text, which is absent when the
// manifest has no script of that name.
type Script = { name: string; text?: string };

// What runs, and where: Vite's server from the project's config, or the
// project's `dev` script, in the project's root; or the project's Nuxt CLI
// through lienzo's entry, which adds the module that keeps the frame from
// showing a cached page. `bun run nuxt` would start the CLI without the IPC
// channel the preload reports on. The CLI runs unforked so the preload runs in
// the process that creates the Vite server. A Nuxt app in a monorepo runs from
// the workspace root with the app as Nuxt's root, as the monorepo's scripts
// run it, because its server code may resolve paths from the cwd. Next's CLI
// runs under Node, the runtime Next is built for, with the script's options. A
// script that does more than start Next runs whole, and Next reads the port
// from its environment.
async function commandOf(
  server: Server,
  root: string,
  script: Script,
  port?: number,
): Promise<Command> {
  const ported = port === undefined ? [] : ["--port", String(port)];

  switch (server) {
    case "config":
      return { command: [...OWN_VITE, VITE], cwd: root };
    case "nuxt": {
      const cwd = await workspaceOf(root);
      const command = ["bun", "--bun", "--no-orphans", NUXT, nuxtCliOf(root)];
      if (cwd !== root) command.push(path.relative(cwd, root));
      command.push("--no-fork", ...ported);

      return { command, cwd };
    }
    case "next": {
      const text = (script.text ?? "next dev").trim();
      if (!ONLY_NEXT_DEV.test(text)) {
        return { command: ["bun", "run", "--no-orphans", script.name], cwd: root };
      }

      const options = text.split(/\s+/).slice(2);
      const cli = Bun.resolveSync("next/dist/bin/next", root);

      return { command: ["node", cli, "dev", ...options, ...ported], cwd: root };
    }
    case "script": {
      const command = ["bun", "--bun", "run", "--no-orphans", script.name];
      // Astro detaches its dev server and exits when it detects an AI agent in
      // the environment; `--ignore-lock` keeps it in the foreground lienzo owns.
      // `bun run` adds the option at the script's end, so to its last command.
      if (LAST_ASTRO_DEV.test((script.text ?? "").trim())) command.push("--ignore-lock");

      return { command, cwd: root };
    }
  }
}

function joined(...options: (string | undefined)[]): string {
  return options.filter(Boolean).join(" ");
}

// What the server's process gets in its environment: the project, the port,
// and what loads lienzo into it. Next's gets the address of lienzo's own
// server, which answers the canvas for it. The server runs in development
// whatever NODE_ENV lienzo inherits: Astro turns hot updates off under "test"
// or "production", and the frames would never reload.
function envOf(project: Project, port?: number, canvas?: string): Record<string, string> {
  const common = {
    NODE_ENV: "development",
    [PROJECT]: packed(project),
    ...(port === undefined ? {} : { [PORT]: String(port) }),
  };
  if (canvas === undefined) {
    return { ...common, BUN_OPTIONS: joined(process.env.BUN_OPTIONS, `--preload=${PRELOAD}`) };
  }

  return {
    ...common,
    ...(port === undefined ? {} : { PORT: String(port) }),
    [CANVAS]: canvas,
    NODE_OPTIONS: joined(process.env.NODE_OPTIONS, `--import=${HOOK}`),
  };
}

// The route on lienzo's own server that Next's server reports its address to.
const LISTENING = "/listening";

async function textOf(request: http.IncomingMessage): Promise<string> {
  let text = "";
  for await (const chunk of request) text += chunk;

  return text;
}

// lienzo's own server, for a framework whose server runs under Node and so
// cannot run lienzo's middleware: it answers the canvas and its API, which
// that server forwards here, and hears the address that server listens on.
// Next's pages carry their own client, which reloads them.
async function canvasServer(project: Project, agents: Agents, listening: (site: string) => void) {
  const answer = middleware(project, null, { agents });
  const server = http.createServer(async (request, response) => {
    if (request.method === "POST" && request.url === LISTENING) {
      listening((JSON.parse(await textOf(request)) as { site: string }).site);
      return response.end();
    }

    return answer(request, response, () => {
      response.statusCode = 404;
      response.end();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };

  return { server, address: `http://127.0.0.1:${port}/` };
}

const isRunning = ({ exitCode, signalCode }: Subprocess) =>
  exitCode === null && signalCode === null;

// How long `dev` waits for the server to report its address.
const WAIT = 60_000;

// The server runs in the project's root, as `vite dev` does, because a
// framework's plugin resolves its peers from there; a Nuxt app in a monorepo
// is the exception `commandOf` names. A Vite server runs under Bun with the
// preload that adds lienzo to every Vite server it creates, and reports and asks
// for agents on the IPC channel. Next's server runs under Node with lienzo's
// hook, and reports to lienzo's own server.
async function serve(
  project: Project,
  server: Server,
  script: Script,
  port?: number,
  wait = WAIT,
): Promise<Running> {
  const listening = Promise.withResolvers<string>();
  const agents = runner({
    root: project.root,
    canvas: async () => new URL(BASE, await listening.promise).href,
    tell: console.log,
  });
  const canvas =
    server === "next" ? await canvasServer(project, agents, listening.resolve) : undefined;

  async function hear(message: { site: string } | AgentsQuestion, from: Subprocess) {
    if ("site" in message) return listening.resolve(message.site);

    const answer = await answerFor(agents, message);
    if (isRunning(from)) from.send(answer);
  }

  const { command, cwd } = await commandOf(server, project.root, script, port);
  const child = Bun.spawn(command, {
    cwd,
    env: { ...process.env, ...envOf(project, port, canvas?.address) },
    stdio: ["inherit", "inherit", "inherit"],
    ...(canvas ? {} : { ipc: hear }),
  });

  void child.exited.then((code) => {
    canvas?.server.close();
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

  // A signal would end a script with an error code, which `bun run` prints.
  // A stopped server has no channel left to send on. `next dev` stops the
  // server it forks when it gets SIGTERM.
  const close = async () => {
    if (isRunning(child)) {
      if (canvas) child.kill("SIGTERM");
      else child.send(CLOSE);
    }
    await child.exited;
  };

  const site = await listening.promise;
  const canvasUrl = new URL(BASE, site).href;

  let withdraw: () => Promise<void>;
  try {
    withdraw = await announce(project.root, canvasUrl);
  } catch (error) {
    await close();
    throw error;
  }
  const exited = child.exited.then(async (code) => {
    await Promise.all([withdraw(), agents.stop()]);
    return code;
  });

  return {
    site,
    canvas: canvasUrl,
    agents,
    exited,
    close: async () => {
      await close();
      await exited;
    },
  };
}

// Starts the project's dev server with lienzo added, without a change to its
// config. The script is the one lienzo.json names, `dev` by default. Only the
// default may be missing, since a project without it still has a server.
export async function dev(project: Project, port?: number, wait = WAIT): Promise<Running> {
  const root = project.root;
  const { dev: name } = await loadConfig(root);
  const script: Script = { name, text: await scriptOf(root, name) };
  if (script.text === undefined && name !== "dev") {
    throw new Error(`${CONFIG} names the script "${name}", which package.json lacks`);
  }
  await ensureVacant(root);

  return serve(project, serverOf(script.text, await needsOf(root)), script, port, wait);
}
