import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadCredentials } from "../cloud/credentials.ts";
import type { Params } from "../commands/command.ts";
import { run } from "../commands/registry.ts";
import { imageFrom, type Image } from "../media/images.ts";
import type { Project } from "../project/project.ts";
import { API, type Result } from "../protocol.ts";
import { agentHeaders } from "./agent.ts";

// The canvas `dev` serves for a project root, written where the CLI and the
// MCP server of the same user look for it. A command they run then goes
// through that server, so it joins the canvas's undo history. `api` is where
// another process reaches it, when that is not where a person opens it.
type Served = { canvas: string; api?: string };
type Announced = Served & { pid: number };

// Codex starts its MCP servers without XDG_RUNTIME_DIR, so a login session's
// usual folder stands in for it.
function runtimeFolder(): string {
  if (process.env.XDG_RUNTIME_DIR) return process.env.XDG_RUNTIME_DIR;
  const usual = `/run/user/${process.getuid?.()}`;

  return existsSync(usual) ? usual : os.tmpdir();
}

function fileOf(root: string): string {
  const runtime = runtimeFolder();
  const key = createHash("sha256").update(root).digest("hex").slice(0, 16);

  return path.join(runtime, "lienzo", `${key}.json`);
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// The canvas a live `dev` process serves for the root. A file left by a
// process that died is removed.
async function servedFor(root: string): Promise<Served | undefined> {
  const file = Bun.file(fileOf(root));
  if (!(await file.exists())) return undefined;

  const announced = (await file.json()) as Announced;
  if (alive(announced.pid)) return announced;

  await rm(fileOf(root), { force: true });
  return undefined;
}

// Where this process reaches the canvas that serves a root.
export async function canvasOf(root: string): Promise<string | undefined> {
  const served = await servedFor(root);

  return served?.api ?? served?.canvas;
}

// One root has one canvas, so a second `dev` would split the undo history.
export async function ensureVacant(root: string): Promise<void> {
  const serving = await servedFor(root);
  if (serving) throw new Error(`lienzo already serves ${root} at ${serving.canvas}`);
}

// Names the canvas for the root until the returned function is called.
export async function announce(
  root: string,
  canvas: string,
  api?: string,
): Promise<() => Promise<void>> {
  await ensureVacant(root);

  const file = fileOf(root);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await Bun.write(file, JSON.stringify({ canvas, api, pid: process.pid } satisfies Announced));

  return async () => {
    if ((await servedFor(root))?.canvas === canvas) await rm(file, { force: true });
  };
}

// The saved `lienzo login` token, for a canvas on a host beside the edge. A
// session host opens for its owner's token; no other host sees it.
async function signedIn(canvas: string, home: string): Promise<Record<string, string>> {
  const credentials = await loadCredentials(home);
  if (!credentials) return {};

  const site = new URL(credentials.edge).hostname.split(".").slice(1).join(".");
  const host = new URL(canvas).hostname;

  return site !== "" && host.endsWith(`.${site}`)
    ? { authorization: `Bearer ${credentials.token}` }
    : {};
}

// Runs a command on the canvas at this address, so it joins that canvas's undo
// history and shows in its Changes tab. The canvas may be on another machine,
// such as a hosted session. `note` is the one lienzo started the agent on.
export async function runOn(
  canvas: string,
  name: string,
  params: Params,
  { home = os.homedir(), agent, note }: { home?: string; agent?: string; note?: string } = {},
): Promise<Result> {
  const response = await fetch(new URL(`${API}run`, canvas), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(agent === undefined ? {} : agentHeaders(agent, note)),
      ...(await signedIn(canvas, home)),
    },
    body: JSON.stringify({ name, params }),
  });
  if (!response.ok) throw new Error(`${canvas} answered ${response.status}`);

  return (await response.json()) as Result;
}

async function contentOn(canvas: string, route: string): Promise<Blob | undefined> {
  const response = await fetch(new URL(API + route, canvas), {
    headers: await signedIn(canvas, os.homedir()),
  });

  return response.ok ? response.blob() : undefined;
}

// An image that a note on the canvas at this address names.
export async function imageOn(canvas: string, name: string): Promise<Image | undefined> {
  const content = await contentOn(canvas, `picture/${name}`);

  return content && imageFrom(content);
}

// A file that a note on the canvas at this address names.
export const fileOn = (canvas: string, name: string) =>
  contentOn(canvas, `file/${encodeURIComponent(name)}`);

// Runs a command on the canvas that serves the project, or in this process
// when none does.
export async function runCommand(
  project: Project,
  name: string,
  params: Params,
  agent?: string,
): Promise<Result> {
  const canvas = await canvasOf(project.root);

  return canvas === undefined
    ? run({ ...project, by: agent === undefined ? "human" : "agent", agent }, name, params)
    : runOn(canvas, name, params, { agent });
}
