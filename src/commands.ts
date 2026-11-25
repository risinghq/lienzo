import path from "node:path";
import { withClass, withoutClass } from "./classes.ts";
import { parseLocation, type Location } from "./location.ts";
import { elementAt, patchClasses, patchText, type ClassAttribute, type Patch } from "./patch.ts";

export type Project = { root: string; classAttribute: ClassAttribute };

// `changed` lists the files a command wrote, relative to the project root.
export type Result =
  | { ok: true; changed: string[]; data?: unknown }
  | { ok: false; reason: string };

export type Command = {
  name: string;
  does: string;
  params: Record<string, string>;
  run(project: Project, params: Record<string, string>): Promise<Result>;
};

function need(params: Record<string, string>, name: string): string {
  const value = params[name];
  if (value === undefined) throw new Error(`missing parameter "${name}"`);
  return value;
}

async function open(project: Project, at: string) {
  const location = parseLocation(at);
  const file = path.resolve(project.root, location.file);
  if (path.relative(project.root, file).startsWith("..")) {
    throw new Error(`${location.file} is outside the project`);
  }
  return { location, file, source: await Bun.file(file).text() };
}

async function edit(
  project: Project,
  at: string,
  patch: (source: string, location: Location) => Patch,
): Promise<Result> {
  const { location, file, source } = await open(project, at);
  const patched = patch(source, location);
  if (!patched.ok) return patched;
  if (patched.code === source) return { ok: true, changed: [] };
  await Bun.write(file, patched.code);
  return { ok: true, changed: [location.file] };
}

const editClasses = (project: Project, at: string, change: (list: string) => string) =>
  edit(project, at, (source, location) =>
    patchClasses(source, location, project.classAttribute, change),
  );

const AT = "location of the element's tag, file:line:column, as its data-lz attribute gives it";

export const commands: Command[] = [
  {
    name: "element.get",
    does: "Reads an element from source: its tag, its class list and its text.",
    params: { at: AT },
    async run(project, params) {
      const { location, source } = await open(project, need(params, "at"));
      const element = elementAt(source, location);
      if (!element) return { ok: false, reason: "no element starts there; the file changed" };
      const held = element.attributes.find((one) => one.name === project.classAttribute);
      const text = element.text && source.slice(element.text.start, element.text.end).trim();
      const data = {
        tag: element.name,
        // null marks a class or text the source computes, which no command can set.
        classes: held ? (held.value?.literal ?? null) : "",
        text: text ?? null,
      };
      return { ok: true, changed: [], data };
    },
  },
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
  {
    name: "text.set",
    does: "Replaces the text of an element that holds only text.",
    params: { at: AT, text: "the new text" },
    run: (project, params) =>
      edit(project, need(params, "at"), (source, location) =>
        patchText(source, location, need(params, "text")),
      ),
  },
];

// Runs a command by name. Bad input is a refusal, like an edit with no span.
export async function run(
  project: Project,
  name: string,
  params: Record<string, string>,
): Promise<Result> {
  const command = commands.find((candidate) => candidate.name === name);
  if (!command) return { ok: false, reason: `no command "${name}"` };
  try {
    return await command.run(project, params);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
