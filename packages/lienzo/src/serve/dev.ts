import type { Subprocess } from "bun";
import http from "node:http";
import path from "node:path";
import { runner, type Agents, type Runner } from "../attend/runner.ts";
import { announce, ensureVacant } from "../client/running.ts";
import { CONFIG } from "../project/config.ts";
import { stackNamed } from "../project/detect.ts";
import { packed, type Project } from "../project/project.ts";
import { loadConfig } from "../project/settings.ts";
import { BASE, SEEN, type Seen } from "../protocol.ts";
import { openHub } from "./channel.ts";
import { CANVAS, DEV, OWN_VITE, PORT, PROJECT, SCHEME } from "./env.ts";
import { hearErrors } from "./errors.ts";
import { middleware } from "./middleware.ts";
import { hookedNode } from "./next/node.ts";

// A dev server with lienzo added. `exited` settles when the server has stopped
// and its agent with it, with the server's exit code.
export type Running = {
  site: string;
  canvas: string;
  agents: Runner;
  exited: Promise<number>;
  close(): Promise<void>;
};

// Where the pages come from: the project's own `dev` script, a Vite server
// `dev` creates from the config of a project with no script, or the CLI of Nuxt
// or Next for a project that depends on it.
export type Server = "config" | "script" | "nuxt" | "next";

// `nuxt dev` on the project itself, with options or none.
const ONLY_NUXT_DEV = /^nux[ti]\s+dev(?:\s+-[^;&|<>()`$]*)?$/;

// `next dev` anywhere in a script, and one that is nothing else.
const NEXT_DEV = /(?:^|\s)next\s+dev(?:\s|$)/;
const ONLY_NEXT_DEV = /^next\s+dev(?:\s+-[^;&|<>()`$]*)?$/;

// `astro dev` as the last command of a script, whatever env or command stands
// before it.
const LAST_ASTRO_DEV = /(?:^|[\s;&|])astro\s+dev(?:\s+[^;&|<>()`$]*)?$/;

// How `dev` serves a project, by its `dev` script and its dependencies. With
// no script, a Nuxt or Next project gets its framework's CLI and any other
// project gets a Vite server from its config. `dev` runs Nuxt's CLI itself, to
// add lienzo's module to the app. Next runs no Vite, so `next dev` runs under
// Node with lienzo's hook, which also reaches a `next dev` among other
// commands. Any other script runs as it is.
export function serverOf(script: string | undefined, needs: Record<string, string> = {}): Server {
  if (script === undefined) {
    if ("nuxt" in needs) return "nuxt";
    return "next" in needs ? "next" : "config";
  }

  if ("nuxt" in needs && ONLY_NUXT_DEV.test(script.trim())) return "nuxt";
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
// showing a cached page, with the script's options. A Nuxt app in a monorepo
// runs from the workspace root with the app as Nuxt's root, as the monorepo's
// scripts run it, because its server code may resolve paths from the cwd.
// Next's CLI runs under Node, the runtime Next is built for, with the script's
// options. A script that does more than start Next runs whole, and Next reads
// the port from its environment.
async function commandOf(
  server: Server,
  root: string,
  script: Script,
  port?: number,
): Promise<Command> {
  const ported = port === undefined ? [] : ["--port", String(port)];
  const text = script.text?.trim();
  // What follows the framework's name and `dev`.
  const options = text?.split(/\s+/).slice(2) ?? [];

  switch (server) {
    case "config":
      return { command: [...OWN_VITE, VITE], cwd: root };
    case "nuxt": {
      const cwd = await workspaceOf(root);
      const command = ["bun", "--bun", "--no-orphans", NUXT, nuxtCliOf(root)];
      if (cwd !== root) command.push(path.relative(cwd, root));
      command.push(...options, "--no-fork", ...ported);

      return { command, cwd };
    }
    case "next": {
      if (text !== undefined && !ONLY_NEXT_DEV.test(text)) {
        return { command: ["bun", "run", "--no-orphans", script.name], cwd: root };
      }

      const cli = Bun.resolveSync("next/dist/bin/next", root);

      return { command: ["node", cli, "dev", ...options, ...ported], cwd: root };
    }
    case "script": {
      const command = ["bun", "--bun", "run", "--no-orphans", script.name];
      // Astro detaches its dev server and exits when it detects an AI agent in
      // the environment; `--ignore-lock` keeps it in the foreground lienzo owns.
      // `bun run` adds the option at the script's end, so to its last command.
      if (LAST_ASTRO_DEV.test(text ?? "")) command.push("--ignore-lock");

      return { command, cwd: root };
    }
  }
}

function joined(...options: (string | undefined)[]): string {
  return options.filter(Boolean).join(" ");
}

// What the server's process gets in its environment: the project, the port,
// what loads lienzo into it, and where lienzo hears it: on lienzo's own server
// for Next, which also answers the canvas for it, or else on a socket. The
// server runs in development whatever NODE_ENV lienzo inherits: Astro turns hot
// updates off under "test" or "production", and the frames would never reload.
function envOf(
  project: Project,
  heard: { canvas: string; node: string } | { hub: string },
  port?: number,
): Record<string, string> {
  const common = {
    NODE_ENV: "development",
    [PROJECT]: packed(project),
    ...(port === undefined ? {} : { [PORT]: String(port) }),
  };
  if ("hub" in heard) {
    return {
      ...common,
      [DEV]: heard.hub,
      BUN_OPTIONS: joined(process.env.BUN_OPTIONS, `--preload=${PRELOAD}`),
    };
  }

  return {
    ...common,
    ...(port === undefined ? {} : { PORT: String(port) }),
    [CANVAS]: heard.canvas,
    // Two ways in for the hook. A script that sets its own NODE_OPTIONS drops
    // the first, and Yarn, which puts its own `node` on the PATH, the second.
    NODE_OPTIONS: joined(process.env.NODE_OPTIONS, `--import=${HOOK}`),
    PATH: [heard.node, process.env.PATH].join(path.delimiter),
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
  let site: URL | undefined;

  const server = http.createServer(async (request, response) => {
    if (request.method === "POST" && request.url === LISTENING) {
      const told = (JSON.parse(await textOf(request)) as { site: string }).site;
      site = new URL(told);
      listening(told);
      return response.end();
    }

    // A command comes here directly, and what it draws is on the site.
    if (site && request.headers.host === new URL(address).host) {
      request.headers.host = site.host;
      request.headers[SCHEME] = site.protocol.slice(0, -1);
    }

    return answer(request, response, () => {
      response.statusCode = 404;
      response.end();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const address = `http://127.0.0.1:${port}/`;

  return { server, address };
}

const isRunning = ({ exitCode, signalCode }: Subprocess) =>
  exitCode === null && signalCode === null;

// How long `dev` waits for the server to report its address, and after how long
// it says that it still waits. A large project's first start takes minutes.
const WAIT = 300_000;
const NOTICE = 30_000;

// How long the processes that hear `dev` get to end the script before it is
// killed: a script may run other commands beside its server.
const CLOSING = 4_000;

// How long the last output of a server that ended gets to arrive.
const LAST_WORDS = 500;

// The shell's exit code for a command it did not find.
const NOT_FOUND = 127;

// `said` is what the server wrote last. The terminal shows it already, so it is
// the cause, for someone who has no terminal.
function endedEarly(code: number, said: string): Error {
  const hint = code === NOT_FOUND ? "; install the project's packages first" : "";

  return new Error(`the dev server exited with code ${code} before serving ${BASE}${hint}`, {
    cause: said,
  });
}

// The folders below that hold an app of a framework lienzo knows.
async function appsBelow(root: string): Promise<string[]> {
  const found: string[] = [];
  for await (const manifest of new Bun.Glob("{*,*/*}/package.json").scan({ cwd: root })) {
    if (manifest.includes("node_modules")) continue;
    const text = await Bun.file(path.join(root, manifest)).text();
    if (stackNamed(text)) found.push(path.dirname(manifest));
  }

  return found.sort();
}

// Vite serves any folder, and a blank page for one that holds no site.
async function ensureSite(root: string) {
  const site = new Bun.Glob("{index.html,vite.config.*}");
  for await (const _ of site.scan({ cwd: root })) return;

  const apps = await appsBelow(root);
  const hint = apps.length > 0 ? `; run lienzo in ${apps.join(" or ")}` : "";
  throw new Error(`${root} has no dev script, index.html or Vite config${hint}`);
}

// The server runs in the project's root, as `vite dev` does, because a
// framework's plugin resolves its peers from there; a Nuxt app in a monorepo
// is the exception `commandOf` names. A Vite server runs under Bun with the
// preload that adds lienzo to every Vite server it creates, and reports and asks
// for agents on a socket. Next's server runs under Node with lienzo's hook, and
// reports to lienzo's own server.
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
  const node = canvas && (await hookedNode(HOOK));
  const hub = canvas ? undefined : openHub(agents, listening.resolve);
  const heard = canvas ? { canvas: canvas.address, node: node!.folder } : { hub: hub!.address };

  const { command, cwd } = await commandOf(server, project.root, script, port);
  const child = Bun.spawn(command, {
    cwd,
    env: { ...process.env, ...envOf(project, heard, port) },
    stdio: ["inherit", "inherit", "pipe"],
  });

  // Another process may not trust the certificate of a site on https, so it
  // reaches the canvas on lienzo's own server.
  const api = async () => new URL(BASE, canvas?.address ?? (await listening.promise)).href;
  const errors = hearErrors(child.stderr, (text) => {
    const seen: Seen[] = [{ problem: { from: "server", text } }];
    void api()
      .then((base) => fetch(new URL(SEEN, base), { method: "POST", body: JSON.stringify(seen) }))
      .catch(() => {});
  });

  void child.exited.then(async (code) => {
    canvas?.server.close();
    void node?.remove();
    hub?.close();
    // What it wrote last may still be on its way. A process it left behind can
    // hold the output open.
    await Promise.race([errors.ended, Bun.sleep(LAST_WORDS)]);
    listening.reject(endedEarly(code, errors.last()));
  });

  // `dev` never hangs: a server lienzo cannot reach within the bound fails
  // with what was missing, and the runaway process is stopped.
  const late = setTimeout(() => {
    listening.reject(new Error(`no server serving ${BASE} listened within ${wait / 1000}s`));
    child.kill();
  }, wait);
  const notice = setTimeout(
    () => console.log("lienzo: still waiting for the dev server to serve a page"),
    NOTICE,
  );
  const settle = () => {
    clearTimeout(late);
    clearTimeout(notice);
  };
  listening.promise.then(settle, settle);

  // A signal ends a script with an error code, which `bun run` prints, so a
  // script gets one only when it outlives its servers. `next dev` stops the
  // server it forks when it gets SIGTERM.
  const close = async () => {
    if (canvas && isRunning(child)) child.kill("SIGTERM");
    hub?.close();

    const killed = setTimeout(() => child.kill("SIGTERM"), CLOSING);
    await child.exited;
    clearTimeout(killed);
  };

  const site = await listening.promise;
  const canvasUrl = new URL(BASE, site).href;

  let withdraw: () => Promise<void>;
  try {
    withdraw = await announce(project.root, canvasUrl, canvas && (await api()));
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

  const server = serverOf(script.text, await needsOf(root));
  if (server === "config") await ensureSite(root);

  return serve(project, server, script, port, wait);
}
