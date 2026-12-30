import { designOf } from "../project/design.ts";
import type { Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import { blocksOf } from "../source/blocks.ts";
import { languageOf } from "../source/language.ts";
import { moduleOf } from "../source/modules.ts";
import { refuse, type Refusal } from "../source/refusal.ts";
import { addRule, freeClass, type Property } from "../source/rules.ts";
import { classFor } from "../source/style.ts";
import { withClass } from "../source/tailwind.ts";
import { editFile, read } from "./file.ts";
import { together } from "./stage.ts";

// The CSS a caller gives a new element, as a JSON object.
export function propertiesIn(text: string): Property[] {
  const parsed: unknown = JSON.parse(text);
  const isObject = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
  if (!isObject || !Object.values(parsed).every((value) => typeof value === "string")) {
    throw new Error("style is a JSON object of CSS properties and their values");
  }

  return Object.entries(parsed as Record<string, string>).map(([property, value]) => ({
    property,
    value,
  }));
}

// Writes a new tag, given the project to write to and the tag's attributes.
type Write = (into: Project, attributes: string) => Promise<Result>;

// The class of a rule written for a new element, before it is made unique.
const CLASS = "layout";

// The Tailwind classes that set the properties, or nothing in a project
// without Tailwind.
async function utilitiesFor(
  project: Project,
  file: string,
  properties: Property[],
): Promise<{ ok: true; list?: string } | Refusal> {
  const design = project.tailwind ? await designOf(project, file) : undefined;
  if (!design) return { ok: true };

  let list = "";
  for (const { property, value } of properties) {
    const added = await classFor(design.system, design.canonical, property, value, "");
    if (!added.ok) return added;
    list = withClass(list, added.name);
  }

  return { ok: true, list };
}

// Writes a new element with a style, the way its file styles the others:
// Tailwind classes, a rule of its own style block, or a class of the CSS module
// it imports.
export async function withStyle(
  project: Project,
  file: string,
  properties: Property[],
  write: Write,
): Promise<Result> {
  const found = languageOf(file);
  if (!found.ok) return found;
  const { language } = found;
  const attribute = language.classAttribute ?? project.classAttribute;

  const utilities = await utilitiesFor(project, file, properties);
  if (!utilities.ok) return utilities;
  if (utilities.list !== undefined) return write(project, ` ${attribute}="${utilities.list}"`);

  const { source } = await read(project, file);
  const own = blocksOf(file, source);
  const hasOwn = own.ok && own.blocks.length > 0;
  const module = hasOwn ? undefined : moduleOf(file, language.defaultImports(file, source));
  const sheet = hasOwn ? file : module?.file;
  if (!sheet) {
    return refuse(`${file} has no Tailwind, style block or CSS module to write the new style in`);
  }

  return together(project, async (held) => {
    const name = freeClass((await read(held, sheet)).source, CLASS);
    const added = await editFile(held, sheet, (css) => addRule(sheet, css, `.${name}`, properties));
    if (!added.ok) return added;

    const value = module ? `{${module.name}.${name}}` : `"${name}"`;
    return write(held, ` ${attribute}=${value}`);
  });
}
