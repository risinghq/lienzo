import type { Project } from "../project/project.ts";
import { patchClasses } from "../source/patch.ts";
import { withClass, withoutClass, withPlainClass } from "../source/tailwind.ts";
import { AT, need, type Command } from "./command.ts";
import { edit } from "./file.ts";

export function editClasses(project: Project, at: string, change: (list: string) => string) {
  return edit(project, at, (source, location) =>
    patchClasses(source, location, project.classAttribute, change),
  );
}

export const classSet: Command = {
  name: "class.set",
  does: "Adds a class to an element. A Tailwind class replaces the classes it overrides.",
  params: { at: AT, class: "the class, for example p-8 or md:gap-4" },

  run(project, params) {
    const added = need(params, "class");
    const add = project.tailwind ? withClass : withPlainClass;

    return editClasses(project, need(params, "at"), (list) => add(list, added));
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
