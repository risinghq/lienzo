import { find } from "../find.ts";

type Answer = "asked" | "yes" | "no";

export function mountReview(root: HTMLElement): void {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-answer]")];
  const typed = find(root, "[data-typed]");

  const show = (answer: Answer) => {
    root.dataset.state = answer;
    typed.textContent = { asked: "", yes: "y", no: "N" }[answer];
    for (const outcome of root.querySelectorAll<HTMLElement>("[data-outcome]")) {
      outcome.hidden = outcome.dataset.outcome !== answer;
    }
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.answer === answer));
    }
  };

  for (const button of buttons) {
    button.addEventListener("click", () => show(button.dataset.answer as Answer));
  }
  show("asked");
}
