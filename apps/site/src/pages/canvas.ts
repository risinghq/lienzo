import "../command.ts";
import { shake } from "@risinghq/ui/feedback";
import { bindChoices } from "../choices.ts";
import { addPrintCard, EDITS, writeHeadline } from "../edits.ts";
import { keepListings } from "../listing.ts";
import { playgroundOf } from "../playground.ts";

// A press before the shop is open waits for it.
const opening = playgroundOf("lines");

for (const group of document.querySelectorAll<HTMLElement>("[data-edit]")) {
  const edit = EDITS[group.dataset.edit as keyof typeof EDITS];

  void bindChoices([...group.querySelectorAll("button")], edit, opening);
}

const words = document.querySelector<HTMLFormElement>("[data-words]")!;

words.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = new FormData(words).get("headline") as string;

  await writeHeadline(await opening, text);
});

const refused = document.querySelector<HTMLElement>("[data-refused]")!;

document.querySelector("[data-refusal]")!.addEventListener("click", async () => {
  const result = await addPrintCard(await opening);
  if (result.ok) return;

  // The same answer a second time would look like no answer.
  refused.textContent = result.reason;
  shake(refused);
});

keepListings(await opening);
