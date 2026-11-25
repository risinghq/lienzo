import { API, type ProjectInfo, type Result } from "../../src/protocol.ts";

async function post(route: string, body: unknown): Promise<Result> {
  const reply = await fetch(API + route, { method: "POST", body: JSON.stringify(body) });

  return (await reply.json()) as Result;
}

export function run(name: string, params: Record<string, string>) {
  return post("run", { name, params });
}

export function undo() {
  return post("undo", {});
}

export function redo() {
  return post("redo", {});
}

export async function project(): Promise<ProjectInfo> {
  const reply = await fetch(`${API}project`);

  return (await reply.json()) as ProjectInfo;
}
