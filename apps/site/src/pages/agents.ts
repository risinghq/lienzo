import "../command.ts";
import { playgroundOf } from "../playground.ts";

const DONE = "Done. Each bar has its count above it.";

const play = document.querySelector<HTMLButtonElement>("[data-play]")!;
const doing = document.querySelector<HTMLElement>("[data-doing]")!;

// Each step comes in as a new element, so it is seen to follow the last.
function say(text: string) {
  const step = document.createElement("span");
  step.className = "run-step";
  step.dataset.enter = "rise";
  step.append(text);

  doing.replaceChildren(step);
}

void playgroundOf("versions");

// A press before the studio is open waits for it.
const opening = playgroundOf("notes");
let isPlaying = false;

play.addEventListener("click", async () => {
  if (isPlaying) return;
  isPlaying = true;
  play.setAttribute("aria-disabled", "true");

  const studio = await opening;
  studio.reset();
  await studio.playRun(say);

  say(DONE);
  play.textContent = "Play it again";
  play.removeAttribute("aria-disabled");
  isPlaying = false;
});
