import type { Result } from "../protocol.ts";
import { keepVersion } from "../source/keep.ts";
import { asked } from "./canvas.ts";
import { need, type Command } from "./command.ts";
import { edit } from "./file.ts";

// Why a variation or a version cannot have this name, or null when it can.
export function refusalOf(name: string): string | null {
  if (/^[a-z0-9-]{1,40}$/.test(name)) return null;

  return `"${name}" is not lowercase letters, digits and dashes`;
}

export const variationOpen: Command = {
  name: "variation.open",
  does: `Opens each version of an element in its own frame, side by side, for a person to choose one. Write the versions first, up to 6, as siblings right after the element in the same source file, with the project's own components and styles. Give the element and every version data-lienzo-variation="<name>", the same on all of them. Give the element data-lienzo-version="original", and each version a short name of its own there, such as "tighter". Names are lowercase letters, digits and dashes. Give every version but the original the hidden attribute. Versions of something new have no original: name each one, and hide all but the first. Put the attributes on elements the browser draws, not on a component that may drop them. Returns the versions the canvas found and the frame that shows each: check that none is missing, and draw each with frame.screenshot. Leave all of them in the source: the person keeps one on the canvas, which removes the others.`,
  params: { name: "the variation's name, as data-lienzo-variation has it" },
  beside: true,

  async run(project, params): Promise<Result> {
    const name = need(params, "name");
    const reason = refusalOf(name);
    if (reason) return { ok: false, reason };

    return asked(project, "variation", name);
  },
};

export const variationKeep: Command = {
  name: "variation.keep",
  title: ({ version }) => `Keep version ${version}`,
  does: "Makes one version of an element the only one: removes the others from the file, and the variation attributes from the one that stays. The canvas runs it when a person presses Keep, so run it only when the person names the version to you.",
  params: {
    at: "address of any version's tag: its file:line:column, or the id its data-lz attribute gives",
    version: "the version to keep, as data-lienzo-version has it",
  },

  async run(project, params): Promise<Result> {
    const version = need(params, "version");
    const reason = refusalOf(version);
    if (reason) return { ok: false, reason };

    return edit(project, need(params, "at"), (source, at) => keepVersion(source, at, version));
  },
};
