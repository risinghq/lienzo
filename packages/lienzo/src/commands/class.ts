import { designOf } from "../project/design.ts";
import type { Project } from "../project/project.ts";
import { parseLocation } from "../source/location.ts";
import { patchClasses } from "../source/patch.ts";
import { refuse } from "../source/refusal.ts";
import { replacedBy } from "../source/style.ts";
import { withClass, withoutClass, withPlainClass } from "../source/tailwind.ts";
import { AT, need, type Command } from "./command.ts";
import { edit } from "./file.ts";
import { classIsComputed, overrideClass } from "./override.ts";

export function editClasses(project: Project, at: string, change: (list: string) => string) {
  return edit(project, at, (source, location) =>
    patchClasses(source, location, project.classAttribute, change),
  );
}

export const classSet: Command = {
  name: "class.set",
  does: "Adds a class to an element. A Tailwind class replaces the classes it overrides.",
  params: { at: AT, class: "the class, for example p-8 or md:gap-4" },

  async run(project, params) {
    const added = need(params, "class");
    const at = need(params, "at");
    const add = project.tailwind ? withClass : withPlainClass;
    const design = project.tailwind
      ? await designOf(project, parseLocation(at).file).catch(() => undefined)
      : undefined;

    const edited = await editClasses(project, at, (list) =>
      add(list, added, design && replacedBy(design.system, list, added)),
    );
    if (edited.ok || !(await classIsComputed(project, at))) return edited;

    const overridden = await overrideClass(project, at, added);

    return overridden.ok ? overridden : refuse(`${edited.reason}, and ${overridden.reason}`);
  },
};

const VARIANT = /^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)*$/;

export const variantSet: Command = {
  name: "variant.set",
  does: "Sets a class of an element under a Tailwind variant, such as hover or md, replacing the class of that variant it overrides.",
  params: {
    at: AT,
    variant: "the variant, without the colon, for example hover or md:dark",
    class: "the class without the variant, for example bg-blue-600",
  },

  async run(project, params) {
    const variant = need(params, "variant");
    const added = need(params, "class");
    if (!project.tailwind) return refuse("the project does not declare tailwindcss");
    if (!VARIANT.test(variant)) return refuse(`"${variant}" is not a variant`);
    if (added.includes(":")) return refuse(`"${added}" already holds a variant`);

    return classSet.run(project, { at: need(params, "at"), class: `${variant}:${added}` });
  },
};

export const classRemove: Command = {
  name: "class.remove",
  does: "Removes a class from an element.",
  params: { at: AT, class: "the class to remove" },

  run(project, params) {
    const removed = need(params, "class");

    return editClasses(project, need(params, "at"), (list) => withoutClass(list, removed));
  },
};
