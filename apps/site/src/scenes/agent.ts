import { PINE, stormCard, VERMILION } from "../canvas/doc.ts";
import { createFrame, type Selection } from "../canvas/frame.ts";
import { createPilot } from "../canvas/pilot.ts";
import { placeOf } from "../canvas/source.ts";
import { createStore, type Author } from "../canvas/store.ts";
import { find } from "../find.ts";

const WIDTH = 390;
const HEIGHT = 520;

export function mountAgent(root: HTMLElement): void {
  const store = createStore(stormCard);
  const stage = find(root, "[data-stage]");
  const history = find(root, "[data-history]");
  const undo = find<HTMLButtonElement>(root, "[data-undo]");
  const commands = find(root, "[data-commands]");

  const select = (selection: Selection) => frame.select(selection);
  const frame = createFrame(store, select);
  stage.append(frame.root);

  const at = (id: string) => placeOf(stormCard, store.written, id);
  const setClass = (id: string, name: string) => ({
    line: `class.set --at ${at(id)} --class ${name}`,
    run: () => {
      select({ id, frame, instance: 0 });
      store.setClass(id, name, "agent");
    },
  });
  const setToken = (value: string) => ({
    line: `token.set --name --color-ink --value "${value}"`,
    run: () => store.setToken("--color-ink", value, "agent"),
  });
  const buttons = [
    setClass("title", "text-6xl"),
    setClass("body", "p-14"),
    setToken(VERMILION),
    setToken(PINE),
  ].map(({ line, run }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "run";
    button.textContent = line;
    button.addEventListener("click", run);
    return button;
  });
  commands.append(...buttons);

  const row = (by: Author, label: string) => {
    const item = document.createElement("li");
    const author = document.createElement("span");
    author.className = "author";
    author.classList.toggle("is-agent", by === "agent");
    author.textContent = by;
    item.append(author, label);
    return item;
  };
  const render = () => {
    undo.disabled = store.history.length === 0;
    const last = store.history.slice(-5).toReversed();
    history.replaceChildren(...last.map(({ by, label }) => row(by, label)));
  };
  store.subscribe(render);
  undo.addEventListener("click", () => store.undo());

  const layOut = () => {
    const padding = Number.parseFloat(getComputedStyle(stage).paddingLeft) * 2;
    frame.resize(WIDTH, Math.min(1, (stage.clientWidth - padding) / WIDTH));
    frame.setHeight(HEIGHT);
  };
  layOut();
  new ResizeObserver(layOut).observe(stage);

  createPilot(find(root, "[data-window]"), async (hand) => {
    await hand.tap(buttons[0]!);
    await hand.wait(700);
    await hand.tap(frame.element("body"));
    await hand.pull(frame, "gap-y", 40);
    await hand.wait(600);
    await hand.tap(buttons[2]!);
    await hand.wait(900);
    await hand.tap(undo);
    await hand.wait(900);
  });

  select({ id: "body", frame, instance: 0 });
  render();
}
