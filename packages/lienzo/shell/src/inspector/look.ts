import { createMemo, createResource } from "solid-js";
import { ask } from "../state/bridge.ts";
import { revision } from "../state/edits.ts";
import { pageChanges } from "../state/layers.ts";
import { isPreviewing } from "../state/preview.ts";
import { selection, type Target } from "../state/selection.ts";
import { edited, shownValue, type Edited } from "./properties.ts";

// A property of the selection as the browser computes it, or nothing while the
// selected elements do not agree on it. It is always the page's own: a preview
// is not read.
export type Look = {
  (property: Edited): string;
  isMixed(property: Edited): boolean;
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
        ask(target.frame, "computed", { ref: target, properties: [...edited] }).catch(() => null),
      ),
    ),
  );

  const values = (property: Edited) => [
    ...new Set((computed.latest ?? []).map((one) => shownValue(one?.[property] ?? ""))),
  ];
  const isMixed = (property: Edited) => values(property).length > 1;
  const look = (property: Edited) => (isMixed(property) ? "" : (values(property)[0] ?? ""));

  return Object.assign(look, { isMixed });
}
