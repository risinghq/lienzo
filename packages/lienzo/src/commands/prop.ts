import { patchProp } from "../source/prop.ts";
import { AT, need, type Command } from "./command.ts";
import { edit } from "./file.ts";

export const propSet: Command = {
  name: "prop.set",
  title: ({ name, value }) => `Set ${name} to ${value}`,
  does: "Sets an attribute of an element, such as href or aria-label, to a string. Refuses an attribute the source computes.",
  params: { at: AT, name: "the attribute name", value: "the new value, a plain string" },

  run(project, params) {
    const name = need(params, "name");
    const value = need(params, "value");

    return edit(project, need(params, "at"), (source, location) =>
      patchProp(source, location, name, value),
    );
  },
};
