import { API, type ProjectInfo, type Result } from "../../src/protocol.ts";

async function post(path: string, body: unknown): Promise<Result> {
  const reply = await fetch(API + path, { method: "POST", body: JSON.stringify(body) });
  return (await reply.json()) as Result;
}

export const run = (name: string, params: Record<string, string>) => post("run", { name, params });
export const undo = () => post("undo", {});
export const redo = () => post("redo", {});

export async function project(): Promise<ProjectInfo> {
  return (await (await fetch(`${API}project`)).json()) as ProjectInfo;
}
