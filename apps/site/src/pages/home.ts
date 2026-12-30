import "../command.ts";
import { bindChoices } from "../choices.ts";
import { EDITS } from "../edits.ts";
import { keepListings } from "../listing.ts";
import { playgroundOf, showsCanvas } from "../playground.ts";

// The canvas has the wide page selected. A small screen shows the phone's
// page alone.
const TRIES = {
  size: showsCanvas() ? EDITS.wide : EDITS.size,
  colour: EDITS.colour,
  button: EDITS.button,
};

const changed = document.querySelector<HTMLElement>("[data-changed]")!;
const reset = document.querySelector<HTMLButtonElement>("[data-reset]")!;
const asItStarted = changed.textContent;

function saidOf(lines: number) {
  if (lines === 0) return asItStarted;

  return lines === 1 ? "1 line changed." : `${lines} lines changed.`;
}

void playgroundOf("versions");
const opening = playgroundOf("shop");

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-try]")) {
  void bindChoices([button], TRIES[button.dataset.try as keyof typeof TRIES], opening);
}

const shop = await opening;

keepListings(shop);
shop.onWrite(() => {
  changed.textContent = saidOf(shop.changedLines());
});
reset.addEventListener("click", () => shop.reset());
