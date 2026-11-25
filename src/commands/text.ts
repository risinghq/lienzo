import { patchText } from "../source/patch.ts";
import { AT, need, type Command } from "./command.ts";
import { edit } from "./file.ts";

export const textSet: Command = {
  name: "text.set",
  does: "Replaces the text of an element that holds only text.",
  params: { at: AT, text: "the new text" },

  run(project, params) {
    const text = need(params, "text");

    return edit(project, need(params, "at"), (source, location) =>
      patchText(source, location, text),
    );
  },
};
