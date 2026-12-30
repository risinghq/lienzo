// Buttons that each write one value of an edit. A pressed one is what the
// source says. Pressing it again puts back what the shop started with.
import type { Edit } from "./edits.ts";
import type { Playground } from "./playground.ts";

const isPressed = (button: HTMLButtonElement) => button.getAttribute("aria-pressed") === "true";

export async function bindChoices(
  buttons: HTMLButtonElement[],
  edit: Edit,
  opening: Promise<Playground>,
) {
  let wanted: string | undefined;

  const press = (value: string | undefined) => {
    for (const button of buttons)
      button.setAttribute("aria-pressed", String(button.value === value));
  };

  // A press before the shop is open shows at once, and the last one is written.
  const choose = async (value: string) => {
    wanted = value;
    press(value);

    const shop = await opening;
    if (wanted === value) await edit.write(shop, value);
  };

  for (const button of buttons) {
    button.addEventListener("click", () => {
      void choose(isPressed(button) ? edit.start : button.value);
    });
  }

  const shop = await opening;
  shop.onWrite(() => press(edit.valueNow(shop)));
}
