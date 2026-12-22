import { INK, PINE, SEA, VERMILION, views } from "../canvas/doc.ts";
import { createFrame, type Frame, type Selection } from "../canvas/frame.ts";
import { createInspector } from "../canvas/inspector.ts";
import { createPilot, type Hand } from "../canvas/pilot.ts";
import { createSource, placeOf } from "../canvas/source.ts";
import { createStore } from "../canvas/store.ts";
import { find } from "../find.ts";

const WIDE = { width: 1280, height: 832 };
const PHONE = { width: 390, height: 844 };
const BETWEEN = 32;
const FITS_BOTH = 620;

const SWATCHES = [
  { name: "Sea", value: SEA },
  { name: "Vermilion", value: VERMILION },
  { name: "Pine", value: PINE },
  { name: "Ink", value: INK },
];

export function mountHero(root: HTMLElement): void {
  const store = createStore(views);
  const stage = find(root, "[data-stage]");
  const typed = find(root, "[data-typed]");
  const undo = find<HTMLButtonElement>(root, "[data-undo]");
  const toggle = find<HTMLButtonElement>(root, "[data-pilot]");

  const select = (selection: Selection) => {
    for (const frame of frames) frame.select(selection);
    source.select(selection.id);
    inspector.select(selection);
  };
  const wide = createFrame(store, select);
  const phone = createFrame(store, select);
  const frames = [wide, phone];
  const source = createSource(store, {
    onSelect: (id) => select({ id, frame: main(), instance: 0 }),
  });
  const inspector = createInspector(store);
  // A narrow stage holds the phone frame alone.
  const main = (): Frame => (wide.root.hidden ? phone : wide);

  stage.append(wide.root, phone.root);
  find(root, "[data-source]").append(source.root);
  find(root, "[data-inspector]").append(inspector.root);

  const swatches = SWATCHES.map(({ name, value }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "swatch";
    button.style.setProperty("--swatch", value);
    button.setAttribute("aria-label", `Set --color-sea to ${name}, ${value}`);
    button.addEventListener("click", () => store.setToken("--color-sea", value, "canvas"));
    return button;
  });
  find(root, "[data-tokens]").append(...swatches);

  const showState = () => {
    undo.disabled = store.history.length === 0;
    const now = store.state.tokens["--color-sea"];
    swatches.forEach((button, index) =>
      button.setAttribute("aria-pressed", String(SWATCHES[index]!.value === now)),
    );
  };
  store.subscribe(showState);
  undo.addEventListener("click", () => store.undo());
  root.addEventListener("keydown", (event) => {
    if (event.key !== "z" || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    store.undo();
  });

  const layOut = () => {
    const padding = Number.parseFloat(getComputedStyle(stage).paddingLeft) * 2;
    const room = stage.clientWidth - padding;
    wide.root.hidden = room < FITS_BOTH;
    if (wide.root.hidden) {
      phone.resize(PHONE.width, Math.min(room, 340) / PHONE.width);
      phone.setHeight(PHONE.height);
      return;
    }
    const scale = (room - BETWEEN) / (WIDE.width + PHONE.width);
    wide.resize(WIDE.width, scale);
    wide.setHeight(WIDE.height);
    phone.resize(PHONE.width, scale);
    phone.setHeight(PHONE.height);
  };
  layOut();
  new ResizeObserver(layOut).observe(stage);

  const step = (name: string) => find(root, `[data-step="${name}"]`);
  const pick = (hand: Hand, frame: Frame, id: string) => hand.tap(frame.element(id));

  const script = async (hand: Hand) => {
    while (store.history.length) store.undo();
    typed.textContent = "";
    const frame = main();

    await pick(hand, frame, "prints");
    await hand.wait(300);
    await hand.pull(frame, "gap-x", 48);
    await hand.wait(900);

    await pick(hand, frame, "title");
    await hand.wait(300);
    await hand.tap(step(frame === wide ? "text-8xl" : "text-5xl"));
    await hand.wait(1100);

    await hand.type(typed, `token.set --name --color-sea --value "${VERMILION}"`);
    await hand.wait(250);
    store.setToken("--color-sea", VERMILION, "agent");
    await hand.wait(1500);

    await pick(hand, phone, "intro");
    await hand.wait(300);
    await hand.pull(phone, "pl", 56);
    await hand.wait(900);

    const at = placeOf(views, store.written, "button");
    await hand.type(typed, `class.set --at ${at} --class rounded-md`);
    await hand.wait(250);
    store.setClass("button", "rounded-md", "agent");
    await hand.wait(1500);

    while (store.history.length) {
      await hand.tap(undo);
      await hand.wait(260);
    }
    await hand.wait(1200);
  };

  const pilot = createPilot(find(root, "[data-window]"), script, {
    loop: true,
    onChange: () => {
      toggle.textContent = pilot.playing ? "Pause" : "Play";
      typed.textContent = "";
    },
  });
  toggle.addEventListener("click", () => (pilot.playing ? pilot.stop() : pilot.play()));

  select({ id: "prints", frame: main(), instance: 0 });
  showState();
}
