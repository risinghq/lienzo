import type { IncomingMessage, ServerResponse } from "node:http";
import { clientOf } from "../client/agent.ts";
import { fileIn } from "../media/files.ts";
import { imageIn } from "../media/images.ts";
import type { Facts } from "../project/project.ts";
import { API, BASE, BRIDGE, MCP } from "../protocol.ts";
import { bridgeFile, shellFile } from "./assets.ts";
import { callerOf } from "./caller.ts";
import { BadBody, isForeign, send, status } from "./http.ts";
import { serveHttp } from "./mcp.ts";
import { answerTo, routesOf } from "./routes.ts";
import { serving, type Options } from "./serving.ts";

// Serves the canvas and its API under /__lienzo/ on the project's dev server,
// so the canvas shares an origin with the pages it frames and can reach them.
export function middleware(facts: Facts, client: string | null, options: Options = {}) {
  const server = serving(facts, options);
  const routes = routesOf(server, client);

  function serveMcp(request: IncomingMessage, response: ServerResponse) {
    const caller = { ...callerOf(request), agent: clientOf(request) };

    return serveHttp(
      {
        run: (name, params) => server.runAs(caller, request, { name, params }),
        image: (name) => imageIn(server.project, name),
        file: (name) => fileIn(server.project, name),
      },
      request,
      response,
    );
  }

  // Undefined when the response is already being written.
  function replyTo(url: string, request: IncomingMessage, response: ServerResponse) {
    if (url === BRIDGE) return bridgeFile();
    if ((url === MCP || url.startsWith(API)) && isForeign(request)) {
      return status(403, "another site's page cannot run commands here");
    }
    if (url === MCP) return void serveMcp(request, response);
    if (!url.startsWith(API)) return shellFile(url.slice(BASE.length));

    const caller = callerOf(request);

    return answerTo(routes, url.slice(API.length), { request, response, caller });
  }

  async function serve(url: string, request: IncomingMessage, response: ServerResponse) {
    try {
      const reply = await replyTo(url, request, response);
      if (reply) await send(response, reply);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      await send(response, status(error instanceof BadBody ? 400 : 500, text));
    }
  }

  return (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const url = (request.url ?? "").split("?")[0]!;

    return url.startsWith(BASE) ? void serve(url, request, response) : next();
  };
}
