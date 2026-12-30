import { putBy, type New } from "../state/moving.ts";
import { setNotice } from "../state/notice.ts";
import { selected } from "../state/selection.ts";

// Puts something new after the selection.
export function place(cargo: New) {
  const target = selected();
  if (target && target.at !== "") void putBy(cargo, target);
  else setNotice("Select an element to put it after, or drag it onto a page.");
}
