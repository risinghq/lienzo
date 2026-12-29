import "../command.ts";
import { drawLines, say } from "../diff.ts";
import { playgroundOf, showsCanvas, type Playground } from "../playground.ts";

const HOME = "src/pages/Home.tsx";
const MEDIUM = "768";
const OPENING = "The shop is opening. Your change comes next.";

const changed = document.querySelector<HTMLElement>("[data-changes]")!;
const reset = document.querySelector<HTMLButtonElement>("[data-reset]")!;
const nothingYet = changed.textContent!.trim();

const TRIES: Record<string, (shop: Playground) => Promise<unknown>> = {
  size: (shop) =>
    shop.run("style.set", {
      at: shop.locate(HOME, "<h1 "),
      property: "font-size",
      value: "60px",
      // The canvas has the wide page selected. The phone's page is alone.
      ...(showsCanvas() && { breakpoint: MEDIUM }),
    }),
  colour: (shop) => shop.run("token.set", { name: "--color-blossom", value: "#e3ac3f" }),
  words: (shop) =>
    shop.run("text.set", { at: shop.locate(HOME, '<Button size="large">'), text: "Buy a print" }),
};

void playgroundOf("versions");

// A press before the shop is open waits for it.
const opening = playgroundOf("shop");
let isOpen = false;

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-try]")) {
  button.addEventListener("click", async () => {
    if (!isOpen) say(changed, OPENING);
    await TRIES[button.dataset.try!]!(await opening);
  });
}

const shop = await opening;
isOpen = true;

shop.onWrite(() => {
  const lines = shop.changes();

  reset.hidden = lines.length === 0;
  if (lines.length > 0) drawLines(changed, lines);
  else say(changed, nothingYet);
});

reset.addEventListener("click", () => shop.reset());
