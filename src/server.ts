import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { run } from "./commands.ts";
import { history } from "./history.ts";
import { API, BASE, type ProjectInfo } from "./protocol.ts";
import type { Project } from "./project.ts";

const SHELL = path.resolve(import.meta.dir, "../dist/shell");

async function body(request: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of request) text += chunk;
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function json(response: ServerResponse, value: unknown) {
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(value));
}

async function file(response: ServerResponse, relative: string) {
  const wanted = path.join(SHELL, relative);
  const inside = !path.relative(SHELL, wanted).startsWith("..");
  const found = inside && relative !== "" && (await Bun.file(wanted).exists());
  // The shell is one page, so an unknown path gets it.
  const served = Bun.file(found ? wanted : path.join(SHELL, "index.html"));
  if (!(await served.exists())) {
    response.statusCode = 503;
    response.end("The canvas is not built. Run `mise run build` in lienzo.");
    return;
  }
  response.setHeader("content-type", served.type);
  response.end(Buffer.from(await served.arrayBuffer()));
}

// Serves the canvas and its API under /__lienzo/ on the project's dev server,
// so the canvas shares an origin with the pages it frames and can reach them.
export function middleware(project: Project) {
  const past = history(project);
  const recording: Project = { ...project, record: past.record };

  return async (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const url = (request.url ?? "").split("?")[0]!;
    if (!url.startsWith(BASE)) return next();
    if (!url.startsWith(API)) return file(response, url.slice(BASE.length));
    const route = url.slice(API.length);
    if (route === "project") {
      const info: ProjectInfo = { name: project.name, classAttribute: project.classAttribute };
      return json(response, info);
    }
    if (request.method !== "POST") {
      response.statusCode = 405;
      return response.end();
    }
    if (route === "undo") return json(response, await past.undo());
    if (route === "redo") return json(response, await past.redo());
    if (route === "run") {
      const { name, params } = await body(request);
      return json(
        response,
        await run(recording, String(name), (params ?? {}) as Record<string, string>),
      );
    }
    response.statusCode = 404;
    response.end();
  };
}
