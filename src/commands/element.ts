import type { ElementData } from "../protocol.ts";
import { elementAt } from "../source/patch.ts";
import { AT, need, type Command } from "./command.ts";
import { open } from "./file.ts";

export const elementGet: Command = {
  name: "element.get",
  does: "Reads an element from source: its tag, its class list and its text.",
  params: { at: AT },

  async run(project, params) {
    const { location, source } = await open(project, need(params, "at"));

    const element = elementAt(source, location);
    if (!element) return { ok: false, reason: "no element starts there; the file changed" };

    const held = element.attributes.find((one) => one.name === project.classAttribute);
    const text = element.text && source.slice(element.text.start, element.text.end).trim();

    const data: ElementData = {
      tag: element.name,
      classes: held ? (held.value?.literal ?? null) : "",
      text: text ?? null,
    };

    return { ok: true, changed: [], data };
  },
};
