import { createMemo } from "solid-js";
import { createAnswer } from "../state/lib/answer.ts";
import { ask } from "../state/frames/bridge.ts";
import { revision } from "../state/source/edits.ts";
import { pageChanges } from "../state/frames/layers.ts";
import { isPreviewing } from "../state/source/preview.ts";
import { statedStyle } from "../state/source/writing.ts";
import { selection, type Target } from "../state/frames/selection.ts";
import { edited, shownValue, type Edited } from "./properties.ts";
import { partsOf } from "./shadows.ts";

// A property of the selection as the browser computes it, or nothing while the
// selected elements do not agree on it. It is always the page's own: a preview
// is not read.
export type Look = {
  (property: Edited): string;
  isMixed(property: Edited): boolean;
  background(): string | undefined;
};

// Tailwind puts four parts before the shadow, as its rings, and keeps the
// shadow by itself in a variable.
const SHADOW_PART = "--tw-shadow";
const hasRings = (shadow: string) => partsOf(shadow, /,/).length > 4;

// The browser's own words for these lose what the source means: a colour's
// notation, or `repeat(3, 1fr)` as three widths in px.
const AS_STATED = new Set<Edited>([
  "color",
  "background-color",
  "border-color",
  "box-shadow",
  "font-family",
  "grid-template-columns",
  "grid-template-rows",
  "aspect-ratio",
]);

export function createLook(): Look {
  type Asked = { targets: Target[]; page: number; revision: number };
  const asked = createMemo<Asked>((before) => {
    const now = { targets: selection(), page: pageChanges(), revision: revision() };
    const isHeld = isPreviewing() && before?.targets === now.targets;

    return isHeld ? before : now;
  });

  const computed = createAnswer(() =>
    Promise.all(
      asked().targets.map((target) =>
        ask(target.frame, "computed", {
          ref: target,
          properties: [
            ...edited,
            SHADOW_PART,
            "background-image",
            "mix-blend-mode",
            "filter",
            "backdrop-filter",
          ],
        }).catch(() => null),
      ),
    ),
  );

  const valueOf = (one: Record<string, string> | null, property: Edited) => {
    const isWithRings = property === "box-shadow" && hasRings(one?.[property] ?? "");

    return shownValue(one?.[isWithRings ? SHADOW_PART : property] ?? "");
  };
  const values = (property: Edited) => [
    ...new Set((computed() ?? []).map((one) => valueOf(one, property))),
  ];
  const isMixed = (property: Edited) => values(property).length > 1;
  const declared = (property: Edited) =>
    AS_STATED.has(property) && selection().length === 1 ? statedStyle(property) : undefined;

  const look = (property: Edited) =>
    isMixed(property) ? "" : (declared(property) ?? values(property)[0] ?? "");
  const background = () => {
    const all = computed() ?? [];
    const safe =
      all.length > 0 &&
      all.every(
        (one) =>
          one &&
          one["background-image"] === "none" &&
          one.opacity === "1" &&
          one["mix-blend-mode"] === "normal" &&
          one.filter === "none" &&
          one["backdrop-filter"] === "none",
      );
    return safe && !isMixed("background-color") ? values("background-color")[0] : undefined;
  };

  return Object.assign(look, { isMixed, background });
}
