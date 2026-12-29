import { createMemo, createResource } from "solid-js";
import { ask } from "../state/bridge.ts";
import { revision } from "../state/edits.ts";
import { pageChanges } from "../state/layers.ts";
import { isPreviewing } from "../state/preview.ts";
import { statedStyle } from "../state/writing.ts";
import { selection, type Target } from "../state/selection.ts";
import { edited, shownValue, type Edited } from "./properties.ts";

// A property of the selection as the browser computes it, or nothing while the
// selected elements do not agree on it. It is always the page's own: a preview
// is not read.
export type Look = {
  (property: Edited): string;
  isMixed(property: Edited): boolean;
  background(): string | undefined;
};

export function createLook(): Look {
  type Asked = { targets: Target[]; page: number; revision: number };
  const asked = createMemo<Asked>((before) => {
    const now = { targets: selection(), page: pageChanges(), revision: revision() };
    const isHeld = isPreviewing() && before?.targets === now.targets;

    return isHeld ? before : now;
  });

  const [computed] = createResource(asked, ({ targets }) =>
    Promise.all(
      targets.map((target) =>
        ask(target.frame, "computed", {
          ref: target,
          properties: [
            ...edited,
            "background-image",
            "mix-blend-mode",
            "filter",
            "backdrop-filter",
          ],
        }).catch(() => null),
      ),
    ),
  );

  const values = (property: Edited) => [
    ...new Set((computed.latest ?? []).map((one) => shownValue(one?.[property] ?? ""))),
  ];
  const isMixed = (property: Edited) => values(property).length > 1;
  function declared(property: Edited): string | undefined {
    if (property !== "color" && property !== "background-color") return undefined;
    if (selection().length !== 1) return undefined;

    return statedStyle(property);
  }

  const look = (property: Edited) =>
    isMixed(property) ? "" : (declared(property) ?? values(property)[0] ?? "");
  const background = () => {
    const all = computed.latest ?? [];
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
