import childProcess, { type ForkOptions } from "node:child_process";
import { realpathSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { BASE } from "../../protocol.ts";
import { CANVAS, SCHEME } from "../env.ts";
import { addBridge } from "../early.ts";
import { allowFraming } from "../framing.ts";

// Loaded with `node --import` into each process of `next dev`. Next's server
// gets lienzo's loader in the config it loads, forwards the canvas and its API
// to lienzo's own server, and tells that server the address it listens on.
//
// This file, config.ts and loader.ts run as the JavaScript `bun run build`
// writes to dist/next, side by side: Node refuses TypeScript in node_modules.

const CONFIG = fileURLToPath(new URL("./config.js", import.meta.url));

// The module of Next that loads a project's config. It exports `loadConfig`
// through a getter, so a new value of the binding is what Next's server gets.
const LOADS_CONFIG = /[\\/]next[\\/]dist[\\/]server[\\/]config\.js$/;

registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (!url.startsWith("file:") || !LOADS_CONFIG.test(fileURLToPath(url))) return loaded;

    const ours = `require(${JSON.stringify(CONFIG)}).withLienzo`;
    const wrap = `\n;loadConfig = ${ours}(loadConfig, require("../../package.json").version);\n`;

    return { ...loaded, source: `${String(loaded.source)}${wrap}` };
  },
});

// The trial Turbopack of Next 14 reads what a loader returns for a `.tsx` file
// as plain JavaScript and fails, so nothing on its pages could be edited. Next
// 14 builds with webpack in any case, so its dev server runs on it too.
const TRIAL = "--turbo";

function leaveTrialTurbopack() {
  const at = process.argv.indexOf(TRIAL);
  if (at < 0) return;

  const next = createRequire(realpathSync(process.argv[1]!));
  const { version } = next("next/package.json") as { version: string };
  if (Number.parseInt(version) >= 15) return;

  process.argv.splice(at, 1);
  console.warn(`lienzo runs Next ${version} without ${TRIAL}, whose pages it cannot edit`);
}

const LOADS_HOOK = `--import=${fileURLToPath(import.meta.url)}`;

// Next writes its Node options again for the server it forks, with one value
// for each, so of the project's `--import` and lienzo's it would drop one.
// Next sees only the project's, and the hook goes with each fork by itself.
function hideHook() {
  process.execArgv = process.execArgv.filter((option) => option !== LOADS_HOOK);

  const options = (process.env.NODE_OPTIONS ?? "").replace(LOADS_HOOK, "").trim();
  if (options) process.env.NODE_OPTIONS = options;
  else delete process.env.NODE_OPTIONS;
}

function followForks() {
  const fork = childProcess.fork;

  childProcess.fork = ((file: string, ...rest: (readonly string[] | ForkOptions | undefined)[]) => {
    const args = rest.find((one) => Array.isArray(one)) as string[] | undefined;
    const options = rest.find((one) => one && !Array.isArray(one)) as ForkOptions | undefined;
    const execArgv = [...(options?.execArgv ?? process.execArgv), LOADS_HOOK];

    return fork(file, args ?? [], { ...options, execArgv });
  }) as typeof fork;
}

const canvas = process.env[CANVAS]!;

type Server = http.Server | https.Server;

const schemeOf = (server: Server) => (server instanceof https.Server ? "https" : "http");

function report(server: Server) {
  const address = server.address();
  if (typeof address !== "object" || !address) return;

  // A report that fails leaves `dev` to fail at its bound, not Next's server.
  const site = `${schemeOf(server)}://localhost:${address.port}/`;
  fetch(new URL("listening", canvas), { method: "POST", body: JSON.stringify({ site }) }).catch(
    () => undefined,
  );
}

function forward(server: Server, request: http.IncomingMessage, response: http.ServerResponse) {
  const out = http.request(
    new URL(request.url!, canvas),
    { method: request.method, headers: { ...request.headers, [SCHEME]: schemeOf(server) } },
    (reply) => {
      response.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(response);
    },
  );
  out.on("error", (error) => {
    response.statusCode = 502;
    response.end(String(error));
  });
  request.pipe(out);
}

// Next's server answers every request it gets, so the canvas is taken before
// Next sees it.
function serveCanvas(prototype: Server) {
  const emit = prototype.emit;

  prototype.emit = function (this: Server, event: string, ...args: unknown[]) {
    if (event === "listening") report(this);

    if (event === "request") {
      const [request, response] = args as [http.IncomingMessage, http.ServerResponse];
      if (request.url?.startsWith(BASE)) {
        forward(this, request, response);
        return true;
      }
      allowFraming(response);
      addBridge(request, response);
    }

    return emit.call(this, event, ...args);
  } as typeof emit;
}

// A dev script can start other Node servers beside Next's, and every one of
// them loads this file.
const isNext = /[\\/]next[\\/]dist[\\/]|[\\/]\.bin[\\/]next$/.test(process.argv[1] ?? "");

if (isNext) {
  leaveTrialTurbopack();
  hideHook();
  followForks();
  // With `--experimental-https` Next's server is of the second class.
  serveCanvas(http.Server.prototype);
  serveCanvas(https.Server.prototype);
}
