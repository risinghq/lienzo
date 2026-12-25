import { createResource } from "solid-js";
import { ask } from "../state/bridge.ts";
import { revision } from "../state/edits.ts";
import { pageChanges } from "../state/layers.ts";
import type { Target } from "../state/selection.ts";
import { edited, shownValue, type Edited } from "./properties.ts";

export type Look = (property: Edited) => string;

// Each edited property as the browser computes it in the element's frame.
export function lookOf(target: () => Target): Look {
  const [computed] = createResource(
    () => ({ target: target(), page: pageChanges(), revision: revision() }),
    ({ target: node }) =>
      ask(node.frame, "computed", { ref: node, properties: [...edited] }).catch(() => null),
  );

  return (property) => shownValue(computed.latest?.[property] ?? "");
}
