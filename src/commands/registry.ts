import type { Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import { classRemove, classSet } from "./class.ts";
import type { Command, Params } from "./command.ts";
import { elementGet } from "./element.ts";
import { textSet } from "./text.ts";

// Every command lienzo has. A new one is added here and nowhere else.
export const commands: Command[] = [elementGet, classSet, classRemove, textSet];

// Runs a command by name. Bad input is a refusal, like an edit with no span.
export async function run(project: Project, name: string, params: Params): Promise<Result> {
  const command = commands.find((candidate) => candidate.name === name);
  if (!command) return { ok: false, reason: `no command "${name}"` };

  try {
    return await command.run(project, params);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
