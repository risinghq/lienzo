import type { Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";

export type Params = Record<string, string>;

// One thing lienzo can do. The CLI, the MCP server and the canvas all reach it
// by name, and `does` and `params` are the help each of them shows.
export type Command = {
  name: string;
  does: string;
  params: Params;

  // The step it leaves in the history, as a person reads it. Present on every
  // command that edits the source.
  title?: (params: Params) => string;

  // Parameters a caller may leave out.
  optional?: Params;

  // It writes nothing and asks nobody, so the canvas may send it in a list.
  reads?: true;

  // It writes nothing and takes seconds, as a screenshot does, so the dev
  // server runs it without holding up the commands after it.
  beside?: true;

  run(project: Project, params: Params): Promise<Result>;
};

// The title of an edit that sets a value, or takes it out when there is none.
export const setTitle = (name = "", value?: string): string =>
  value ? `Set ${name} to ${value}` : `Remove ${name}`;

export const AT =
  "address of the element: the file:line:column of its tag, or the id its data-lz attribute gives";

export function need(params: Params, name: string): string {
  const value = params[name];
  if (value === undefined) throw new Error(`missing parameter "${name}"`);

  return value;
}
