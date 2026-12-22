import { find } from "./find.ts";
import { mountAgent } from "./scenes/agent.ts";
import { mountHero } from "./scenes/hero.ts";
import { mountMove } from "./scenes/move.ts";
import { mountRefuse } from "./scenes/refuse.ts";
import { mountReview } from "./scenes/review.ts";
import { mountWidth } from "./scenes/width.ts";

const COPIED_MS = 1600;

function bindCopy(button: HTMLButtonElement): void {
  const label = button.textContent;
  let timer: number | undefined;
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(button.dataset.copy ?? "");
    button.textContent = "Copied";
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      button.textContent = label;
    }, COPIED_MS);
  });
}

for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
  bindCopy(button);
}

const scenes = {
  hero: mountHero,
  width: mountWidth,
  move: mountMove,
  refuse: mountRefuse,
  agent: mountAgent,
  review: mountReview,
};
for (const [name, mount] of Object.entries(scenes)) mount(find(document, `[data-scene=${name}]`));
