import path from "node:path";
import { withClass, withoutClass } from "./classes.ts";
import { parseLocation } from "./location.ts";
import { patchClasses, type ClassAttribute } from "./patch.ts";

export type Project = { root: string; classAttribute: ClassAttribute };

export type Result = { ok: true; changed: string[] } | { ok: false; reason: string };

export type Command = {
  name: string;
  does: string;
  params: Record<string, string>;
  run(project: Project, params: Record<string, string>): Promise<Result>;
};

function need(params: Record<string, string>, name: string): string {
  const value = params[name];
  if (!value) throw new Error(`missing --${name}`);
  return value;
}

async function editClasses(
  project: Project,
  at: string,
  change: (list: string) => string,
): Promise<Result> {
  const location = parseLocation(at);
  const file = path.resolve(project.root, location.file);
  if (path.relative(project.root, file).startsWith("..")) {
    return { ok: false, reason: `${location.file} is outside the project` };
  }
  const source = await Bun.file(file).text();
  const patch = patchClasses(source, location, project.classAttribute, change);
  if (!patch.ok) return patch;
  if (patch.code === source) return { ok: true, changed: [] };
  await Bun.write(file, patch.code);
  return { ok: true, changed: [location.file] };
}

const AT = "location of the element's tag, file:line:column, as its data-lz attribute gives it";

export const commands: Command[] = [
  {
    name: "class.set",
    does: "Adds a Tailwind class to an element, replacing the classes it overrides.",
    params: { at: AT, class: "the class, for example p-8 or md:gap-4" },
    run: (project, params) =>
      editClasses(project, need(params, "at"), (list) => withClass(list, need(params, "class"))),
  },
  {
    name: "class.remove",
    does: "Removes a class from an element.",
    params: { at: AT, class: "the class to remove" },
    run: (project, params) =>
      editClasses(project, need(params, "at"), (list) => withoutClass(list, need(params, "class"))),
  },
];
