import { createAnswer } from "../lib/answer.ts";
import { ask } from "./bridge.ts";
import { addFrame, frames } from "./frames.ts";
import { layerFrame, pageChanges } from "./layers.ts";
import { exampleOf, frameOn, parameterOf, setAsked } from "./pages.ts";
import { isSame, selected, selectFrame, selection } from "./selection.ts";
import { STILL_BELOW_ZOOM } from "./tier.ts";
import { fitFrames } from "./view.ts";

const PAGE_WIDTH = 1280;

// A new page opens as wide as the one being looked at.
const widthNow = () => frames.find(({ id }) => id === layerFrame())?.width ?? PAGE_WIDTH;

// The width is read before the frame is there to be looked at.
function addPage(path: string, width = widthNow()) {
  const added = addFrame(path, width);
  queueMicrotask(() => fitFrames([added], STILL_BELOW_ZOOM));
}

// Goes to the page: to its frame, or to a new one when the canvas has none. A
// route takes an address the project links to, or else asks for one.
export async function openPage(page: string) {
  const shown = frameOn(page);
  if (shown) {
    selectFrame(shown.id);
    fitFrames([shown.id], STILL_BELOW_ZOOM);
    return;
  }

  if (!parameterOf(page)) return addPage(page);

  const example = await exampleOf(page);
  if (example) addPage(example.address);
  else setAsked(page);
}

// The page that a click on the selected element would open for a visitor.
const link = createAnswer(() => {
  pageChanges();
  const target = selected();
  if (!target || selection().length > 1) return undefined;

  return ask(target.frame, "linkAt", { ref: target }).then((path) => ({ target, path }));
});

export function linkedPage(): string | undefined {
  const last = link();

  return last && isSame(last.target, selected()) ? (last.path ?? undefined) : undefined;
}

export function openLink() {
  const page = linkedPage();
  if (page !== undefined) void openPage(page);
}
