import type { Result } from "../protocol.ts";
import { asked } from "./canvas.ts";
import { need, type Command } from "./command.ts";

// Why a variation or a version cannot have this name, or null when it can.
export function refusalOf(name: string): string | null {
  if (/^[a-z0-9-]{1,40}$/.test(name)) return null;

  return `"${name}" is not lowercase letters, digits and dashes`;
}

export const variationOpen: Command = {
  name: "variation.open",
  does: `Opens each version of an element in its own frame, side by side, for a person to choose one. Write the versions first, up to 6, as siblings right after the element in the same source file, with the project's own components and styles. Give the element and every version data-lienzo-variation="<name>", the same on all of them. Give the element data-lienzo-version="original", and each version a short name of its own there, such as "tighter". Names are lowercase letters, digits and dashes. Give every version but the original the hidden attribute. Versions of something new have no original: name each one, and hide all but the first. Put the attributes on elements the browser draws, not on a component that may drop them. Returns the versions the canvas found and the frame that shows each: check that none is missing, and draw each with frame.screenshot. Leave all of them in the source; the person's choice comes back as a note.`,
  params: { name: "the variation's name, as data-lienzo-variation has it" },
  beside: true,

  async run(project, params): Promise<Result> {
    const name = need(params, "name");
    const reason = refusalOf(name);
    if (reason) return { ok: false, reason };

    return asked(project, "variation", name);
  },
};
