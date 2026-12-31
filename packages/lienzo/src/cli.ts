#!/usr/bin/env bun
import os from "node:os";
import path from "node:path";
import { agentCalled } from "./attend/agents.ts";
import { bench } from "./bench/bench.ts";
import { askOnTerminal } from "./share/ask.ts";
import { share } from "./share/client.ts";
import { checkoutOf } from "./cloud/checkout.ts";
import { DEFAULT_EDGE, loadCredentials, saveCredentials } from "./cloud/credentials.ts";
import { choose, describe, link } from "./cloud/link.ts";
import { login } from "./cloud/login.ts";
import { diskStore, manifestPath } from "./capture/manifest.ts";
import { localRunner } from "./job/job.ts";
import { jobServer } from "./job/server.ts";
import { review } from "./capture/review.ts";
import { snap } from "./capture/snap.ts";
import { commands } from "./commands/registry.ts";
import { loadProject } from "./project/project.ts";
import { settingsFile, settingsText } from "./project/settings.ts";
import { stateFolder } from "./project/state.ts";
import { sandbox } from "./sandbox/sandbox.ts";
import { sessionServer } from "./session/session.ts";
import { build } from "./serve/build.ts";
import { dev, type Running } from "./serve/dev.ts";
import { fileIn } from "./media/files.ts";
import { imageIn } from "./media/images.ts";
import { serve } from "./serve/mcp.ts";
import { fileOn, imageOn, runCommand, runOn } from "./client/running.ts";

function usage(): string {
  const listed = commands.flatMap((command) => [
    `  ${command.name}  ${command.does}`,
    ...Object.entries(command.params).map(([name, does]) => `      --${name}  ${does}`),
    ...Object.entries(command.optional ?? {}).map(([name, does]) => `      [--${name}]  ${does}`),
  ]);

  return [
    "lienzo <command> [--root DIR] [--class-attribute className|class] [--canvas URL] [--param value]...",
    "  --canvas  runs a command, or serves mcp, on the canvas at URL (a session's /__lienzo/ page) instead of this project",
    "",
    "  dev  Starts the project's dev server and the canvas. [--share 1] also opens it to a designer at a link on the edge.",
    "      [--port]  port to listen on",
    "      [--agent]  claude, codex or the command of another ACP agent, started on each note left on the canvas",
    "  bench  Opens frames of a page on the canvas, pans and zooms, and prints the frame rate and the work the browser did.",
    "      [--frames]  frames to open, 12 by default",
    "      [--path]  pages to open, separated by commas, / by default",
    "  build  Builds the project as it ships, with each element stamped with its source.",
    "  snap  Builds the project, captures each frame twice, and writes a manifest of PNG hashes.",
    "  review  Compares this commit's capture with its merge-base's and writes a page of the differences.",
    "      --base  ref to compare against, origin/HEAD by default",
    "  settings  Prints the file this project's settings are in, and what it holds.",
    "  job  Clones a repository at a commit, applies steps, installs and snaps into the store under --root.",
    "      --repo  repository to clone",
    "      --sha  commit to capture",
    "      [--steps]  JSON array of {name, params} commands applied before capture",
    "      [--folder]  folder of the project in the repository, its root when absent",
    "      [--config]  JSON settings of a project that commits no lienzo.json",
    "      [--work]  folder to clone in",
    "  job-server  Serves jobs over HTTP: POST /run, then GET /manifests/SHA and /blobs/HASH.",
    "      [--port]  port to listen on, 8080 by default",
    "      [--work]  folder to clone in",
    "  sandbox  Installs the project, starts its dev server, and opens it on every interface.",
    "      --port  port to open",
    "  session  Serves the control of a hosted authoring session: POST /start clones, installs and opens the dev server on 8080; GET /changed lists the edited files, GET /settings the project's settings.",
    "      [--port]  control port, 8081 by default",
    "      [--work]  folder to clone in",
    "  login  Signs in with GitHub and keeps a token for lienzo.rising.sh.",
    "      [--edge]  the service to sign in to",
    "  link  Registers this repository and folder as a project on lienzo.rising.sh and prints its page.",
    "      [--yes]  1 to skip the confirmation",
    "  mcp  Serves the commands below to an agent, as MCP tools on stdio.",
    "      [--as]  the name the canvas shows for the agent, its client's own by default",
    "      [--commits]  no leaves out the commands that commit",
    "      [--note]  with --canvas, the note the agent was started on, which holds the files it writes",
    ...listed,
  ].join("\n");
}

// A command's own lines of the usage: its name, then its flags, set deeper.
function usageOf(name: string): string {
  const lines = usage().split("\n");
  const start = lines.findIndex((line) => line.startsWith(`  ${name}  `));
  if (start < 0) throw new Error(`no command "${name}"; lienzo help lists them`);

  const length = lines.slice(start + 1).findIndex((line) => !line.startsWith("      "));
  const end = length < 0 ? lines.length : start + 1 + length;

  return [lines[0], "", ...lines.slice(start, end)].join("\n");
}

// Whether help stands where a flag's name does: a flag's value can be any text.
function asksHelp(args: string[]): boolean {
  return args.some((arg, index) => index % 2 === 0 && (arg === "--help" || arg === "-h"));
}

function flagsOf(args: string[]): Record<string, string> {
  const flags: Record<string, string> = {};

  for (let index = 0; index < args.length; index += 2) {
    const name = args[index]!;
    const value = args[index + 1];

    if (!name.startsWith("--") || value === undefined) throw new Error(`bad argument "${name}"`);
    flags[name.slice(2)] = value;
  }

  return flags;
}

function untilClosed(stream: NodeJS.ReadStream): Promise<void> {
  return new Promise((resolve) => stream.on("close", resolve));
}

// A container ends only when its first process does, and that process gets no
// default handling of a signal: unheard, a SIGTERM leaves the container running.
// Call it before the server prints its address, since a stop can follow at once.
function untilStopped(): Promise<void> {
  return new Promise((resolve) => {
    for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => resolve());
  });
}

const QUIET_MS = 3_000;

// The caller reads a job's capture out after the job has answered, so an answer
// alone does not end the work.
async function untilQuiet(server: { pendingRequests: number }): Promise<void> {
  let busy = Date.now();
  while (Date.now() - busy < QUIET_MS) {
    if (server.pendingRequests > 0) busy = Date.now();
    await Bun.sleep(100);
  }
}

// A signal stops the server, and an agent never outlives it. The next signal
// ends this process at once.
function closeOnSignal(running: Running) {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => void running.close());
  }
}

async function main(): Promise<number> {
  const [name, ...rest] = process.argv.slice(2);

  if (!name || name === "help" || name === "--help" || name === "-h") {
    console.log(usage());
    return 0;
  }

  if (asksHelp(rest)) {
    console.log(usageOf(name));
    return 0;
  }

  const { root = ".", "class-attribute": attribute, canvas, ...params } = flagsOf(rest);
  if (attribute !== undefined && attribute !== "className" && attribute !== "class") {
    throw new Error("--class-attribute is className or class");
  }

  if (name === "job") {
    if (!params.repo || !params.sha) throw new Error("job needs --repo and --sha");
    const done = await localRunner({ work: params.work ?? os.tmpdir() }).run(
      {
        repo: params.repo,
        sha: params.sha,
        steps: JSON.parse(params.steps ?? "[]"),
        root: params.folder,
        config: params.config === undefined ? undefined : JSON.parse(params.config),
      },
      diskStore(root),
    );
    if (!done.ok) {
      console.error(done.reason);
      return 1;
    }

    console.log(done.manifest.commit);
    return 0;
  }

  if (name === "job-server") {
    const server = jobServer(
      localRunner({ work: params.work ?? os.tmpdir() }),
      diskStore(root),
      Number(params.port ?? 8080),
    );
    const stopped = untilStopped();
    console.log(`jobs  ${server.url.href}`);
    await stopped;
    await untilQuiet(server);

    return 0;
  }

  if (name === "session") {
    let close = async () => {};
    const server = sessionServer(
      async (dir, report) => {
        const { running } = await sandbox(await loadProject(dir, attribute), 8080, report);
        close = running.close;

        return {
          site: running.site,
          canvas: new URL(running.canvas).pathname,
          close: running.close,
        };
      },
      params.work ?? os.tmpdir(),
      Number(params.port ?? 8081),
    );
    const stopped = untilStopped();
    console.log(`session  ${server.url.href}`);
    await stopped;
    await close();

    return 0;
  }

  if (name === "login") {
    const credentials = await login(
      params.edge ?? DEFAULT_EDGE,
      {
        fetch,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        tell: (message) => console.log(message),
      },
      `lienzo cli on ${os.hostname()}`,
    );
    await saveCredentials(credentials);
    console.log(`signed in as ${credentials.login}`);

    return 0;
  }

  if (name === "link") {
    const credentials = await loadCredentials();
    if (!credentials) throw new Error("run `lienzo login` first");

    const checkout = await checkoutOf(root);
    if (!checkout.repo) throw new Error("the `origin` remote is not a GitHub repository");
    const choice = await choose(checkout);
    console.log(describe(checkout.repo, choice));
    if (params.yes !== "1" && prompt("Link this project? [y/N]")?.toLowerCase() !== "y") return 1;

    console.log(await link(credentials, checkout, choice, fetch));
    return 0;
  }

  if (canvas !== undefined) {
    if (name === "mcp") {
      await serve(
        {
          run: (command, given, agent) =>
            runOn(canvas, command, given, { agent: params.as ?? agent, note: params.note }),
          image: (name) => imageOn(canvas, name),
          file: (name) => fileOn(canvas, name),
        },
        params.commits !== "no",
      );
      await untilClosed(process.stdin);
      return 0;
    }
    if (!commands.some((command) => command.name === name)) {
      throw new Error(`--canvas runs a command, and "${name}" is not one`);
    }

    const result = await runOn(canvas, name, params);
    console.log(JSON.stringify(result));

    return result.ok ? 0 : 1;
  }

  const project = await loadProject(root, attribute);

  if (name === "mcp") {
    await serve(
      {
        run: (command, given, agent) => runCommand(project, command, given, params.as ?? agent),
        image: (one) => imageIn(project, one),
        file: (one) => fileIn(project, one),
      },
      params.commits !== "no",
    );
    await untilClosed(process.stdin);
    return 0;
  }

  if (name === "dev") {
    const agent = params.agent === undefined ? undefined : await agentCalled(params.agent);
    const running = await dev(project, params.port ? Number(params.port) : undefined);
    closeOnSignal(running);
    console.log(`site    ${running.site}\ncanvas  ${running.canvas}`);

    if (params.share === "1") {
      const credentials = await loadCredentials();
      if (!credentials) throw new Error("run `lienzo login` before --share 1");
      const shared = await share({
        site: running.site,
        edge: params.edge ?? credentials.edge,
        token: credentials.token,
        approve: askOnTerminal(process.stdin, process.stdout),
        name: path.basename(path.resolve(root)),
      });
      console.log(`share   ${shared.link}`);
      const viewing = await fetch(
        new URL(`/hosts/${shared.id}/link`, params.edge ?? credentials.edge),
        {
          method: "POST",
          headers: { authorization: `Bearer ${credentials.token}` },
          body: JSON.stringify({ role: "viewer" }),
        },
      );
      if (viewing.ok) console.log(`viewer  ${((await viewing.json()) as { link: string }).link}`);
      const access = await fetch(new URL("/__lz/agent", shared.link), {
        headers: { authorization: `Bearer ${credentials.token}` },
      });
      if (access.ok) {
        const { mcp, token } = (await access.json()) as { mcp: string; token: string };
        console.log(`mcp     ${mcp}\ntoken   ${token}`);
      }
      void running.exited.then(shared.close);
    }
    if (agent !== undefined) await running.agents.call(agent);
    return await running.exited;
  }

  if (name === "bench") {
    const running = await dev(project);
    try {
      const paths = (params.path ?? "/").split(",");
      const result = await bench(running.canvas, paths, Number(params.frames ?? 12));
      console.log(JSON.stringify(result, null, 2));
    } finally {
      await running.close();
    }

    return 0;
  }

  if (name === "build") return await build(project);

  if (name === "snap") {
    const snapped = await snap(project);
    if (!snapped.ok) {
      console.error(snapped.reason);
      return 1;
    }

    const file = manifestPath(stateFolder(project.root), snapped.manifest.commit);
    console.log(`${Object.keys(snapped.manifest.frames).length} frames  ${file}`);
    return 0;
  }

  if (name === "review") {
    const reviewed = await review(project.root, params.base ?? "origin/HEAD");
    if (!reviewed.ok) {
      console.error(reviewed.reason);
      return 1;
    }

    console.log(`${reviewed.check.title}\n${reviewed.check.summary}`);
    return 0;
  }

  if (name === "settings") {
    const settings = await settingsFile(project.root);
    console.log(`${settings.file}\n${(await settingsText(settings)).trim()}`);
    return 0;
  }

  if (name === "sandbox") {
    if (!params.port) throw new Error("sandbox needs --port");
    const { running, forwarded } = await sandbox(project, Number(params.port));
    const canvas = new URL(new URL(running.canvas).pathname, `http://localhost:${forwarded.port}`);
    console.log(`canvas  ${canvas.href}`);

    return await running.exited;
  }

  const result = await runCommand(project, name, params);
  console.log(JSON.stringify(result));

  return result.ok ? 0 : 1;
}

try {
  process.exit(await main());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
