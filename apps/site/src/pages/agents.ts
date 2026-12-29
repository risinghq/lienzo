import "../command.ts";
import { playgroundOf } from "../playground.ts";

const DONE = "Done. Each bar has its count above it.";

const play = document.querySelector<HTMLButtonElement>("[data-play]")!;
const doing = document.querySelector<HTMLElement>("[data-doing]")!;

void playgroundOf("versions");
const studio = await playgroundOf("notes");

play.disabled = false;
play.addEventListener("click", async () => {
  play.disabled = true;
  studio.reset();

  await studio.playRun((step) => {
    doing.textContent = step;
  });
  doing.textContent = DONE;
  play.textContent = "Play it again";
  play.disabled = false;
});
