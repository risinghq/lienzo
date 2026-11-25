import type { ElementData } from "../protocol.ts";
import { tagAt } from "../source/language.ts";
import { AT, need, type Command } from "./command.ts";
import { open } from "./file.ts";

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
