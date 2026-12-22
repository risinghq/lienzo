import { shipCard } from "../canvas/doc.ts";
import { createFrame, type Selection } from "../canvas/frame.ts";
import { createInspector } from "../canvas/inspector.ts";
import { createPilot } from "../canvas/pilot.ts";
import { createSource } from "../canvas/source.ts";
import { createStore } from "../canvas/store.ts";
import { find } from "../find.ts";

const WIDTH = 390;
const HEIGHT = 420;

export function mountRefuse(root: HTMLElement): void {
  const store = createStore(shipCard);
  const stage = find(root, "[data-stage]");
  const notice = find(root, "[data-notice]");

  const select = (selection: Selection) => {
    frame.select(selection);
    source.select(selection.id);
    inspector.select(selection);
    notice.textContent = "";
  };
  const frame = createFrame(store, select);
  const source = createSource(store, {
    theme: false,
    onSelect: (id) => select({ id, frame, instance: 0 }),
  });
  const inspector = createInspector(store, {
    onRefuse: (reason) => {
      notice.textContent = reason;
    },
  });
  stage.append(frame.root);
  find(root, "[data-source]").append(source.root);
  find(root, "[data-inspector]").append(inspector.root);

  const layOut = () => {
    const padding = Number.parseFloat(getComputedStyle(stage).paddingLeft) * 2;
    frame.resize(WIDTH, Math.min(1, (stage.clientWidth - padding) / WIDTH));
    frame.setHeight(HEIGHT);
  };
  layOut();
  new ResizeObserver(layOut).observe(stage);

  createPilot(find(root, "[data-window]"), async (hand) => {
    await hand.tap(frame.element("page"));
    await hand.tap(find(root, '[data-step="p-8"]'));
    await hand.wait(900);
    await hand.tap(frame.element("caption"));
    await hand.wait(300);
    await hand.tap(find(root, '[data-step="p-6"]'));
    await hand.wait(1200);
  });

  select({ id: "caption", frame, instance: 0 });
}
