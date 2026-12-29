import "../command.ts";
import { drawLines, say } from "../diff.ts";
import { playgroundOf, type Playground, type Ran } from "../playground.ts";

const HOME = "src/pages/Home.tsx";
const MEDIUM = "768";
const OPENING = "The shop is opening. Your change comes next.";

const headlineIn = (shop: Playground) => shop.locate(HOME, "<h1 ");

const EDITS: Record<string, (shop: Playground, value: string) => Promise<Ran>> = {
  size: (shop, value) =>
    shop.run("style.set", { at: headlineIn(shop), property: "font-size", value }),

  wide: (shop, value) =>
    shop.run("style.set", {
      at: headlineIn(shop),
      property: "font-size",
      value,
      breakpoint: MEDIUM,
    }),

  colour: (shop, value) => shop.run("token.set", { name: "--color-blossom", value }),

  words: (shop, text) => shop.run("text.set", { at: headlineIn(shop), text }),

  order: (shop, place) =>
    shop.run("element.move", {
      at: shop.locate(HOME, '<p className="max-w-md'),
      place,
      to: shop.locate(HOME, '<div className="flex gap-3">'),
    }),

  refusal: (shop, tag) =>
    shop.run("element.insert", {
      at: headlineIn(shop),
      tag,
      place: "after",
      from: "src/parts/PrintCard.tsx",
    }),
};

// A press before the shop is open waits for it.
const opening = playgroundOf("lines");
let isOpen = false;
void opening.then(() => (isOpen = true));

function show(wrote: HTMLElement, { result, lines }: Ran) {
  if (!result.ok) say(wrote, `Refused: ${result.reason}`);
  else if (lines.length === 0) say(wrote, "The source says that already.");
  else drawLines(wrote, lines);
}

for (const section of document.querySelectorAll<HTMLElement>("[data-edit]")) {
  const wrote = section.querySelector<HTMLElement>("[data-wrote]")!;
  const edit = async (value: string) => {
    if (!isOpen) say(wrote, OPENING);
    show(wrote, await EDITS[section.dataset.edit!]!(await opening, value));
  };

  section.querySelector("form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void edit(section.querySelector("input")!.value);
  });

  for (const button of section.querySelectorAll<HTMLButtonElement>(".choices button")) {
    button.addEventListener("click", () => void edit(button.value));
  }
}
