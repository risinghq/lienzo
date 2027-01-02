import { ask } from "../frames/bridge.ts";
import { apply, naming } from "./edits.ts";
import { addresses, selected, selection } from "../frames/selection.ts";

// For elements the page does not draw, which lie nowhere.
const STACKED = { tag: "div", style: { display: "flex", "flex-direction": "column" } };

// Puts the selected elements in a container that lays them out as they lie now.
export async function wrapSelected() {
  const target = selected();
  if (!target) return;

  const elements = addresses();
  const refs = selection();
  const arranged = await ask(target.frame, "arranged", { refs }).catch(() => null);
  const { tag, style } = arranged ?? STACKED;

  await apply("element.wrap", { ...naming(elements), tag, style: JSON.stringify(style) });
}
