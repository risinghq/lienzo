import type { ElementData } from "../protocol.ts";
import { tagAt } from "../source/language.ts";
import { duplicateElement, removeElement } from "../source/structure.ts";
import { AT, need, type Command } from "./command.ts";
import { edit, open } from "./file.ts";

export const elementRemove: Command = {
  name: "element.remove",
  does: "Removes an element from source, with its lines when it stands alone on them.",
  params: { at: AT },

  run(project, params) {
    return edit(project, need(params, "at"), removeElement);
  },
};

export const elementDuplicate: Command = {
  name: "element.duplicate",
  does: "Copies an element right after itself and returns the copy's location as `at`.",
  params: { at: AT },

  run(project, params) {
    return edit(project, need(params, "at"), duplicateElement);
  },
};

export const elementGet: Command = {
  name: "element.get",
  does: "Reads an element from source: its tag, its class list and its text.",
  params: { at: AT },

  async run(project, params) {
    const { location, source } = await open(project, need(params, "at"));

    const tag = tagAt(source, location);
    if (!tag.ok) return tag;

    const classes = tag.classes(project.classAttribute);

    const data: ElementData = {
      tag: tag.name,
      classes: classes.ok ? classes.value : null,
      text: tag.text.ok ? tag.text.value.trim() : null,
    };

    return { ok: true, changed: [], data };
  },
};
