import { STEP } from "../canvas/classes.ts";
import { centreOf, createPilot } from "../canvas/pilot.ts";
import { find } from "../find.ts";

const EDGE = 24;
const REACH = 6;
const KEY_STEP = 4;

type Axis = { value: number; guide?: number };

function snap(value: number, size: number, room: number): Axis {
  const most = room - size;
  const kept = Math.min(most, Math.max(0, value));
  const lines = [
    { value: EDGE, guide: EDGE },
    { value: Math.round(most / 2), guide: room / 2 },
    { value: most - EDGE, guide: room - EDGE },
  ];
  const near = lines.find((line) => Math.abs(line.value - kept) <= REACH);

  return near ?? { value: Math.min(most, Math.round(kept / STEP) * STEP) };
}

const classFor = (side: string, px: number) =>
  px % STEP === 0 ? `${side}-${px / STEP}` : `${side}-[${px}px]`;

export function mountMove(root: HTMLElement): void {
  const stage = find(root, "[data-stage]");
  const note = find(root, "[data-note]");
  const label = find(root, "[data-label]");
  const code = find(root, "[data-class]");
  const guides = { x: find(root, "[data-guide=x]"), y: find(root, "[data-guide=y]") };
  let left = EDGE;
  let top = EDGE;

  const write = () => {
    code.textContent = `absolute ${classFor("left", left)} ${classFor("top", top)}`;
  };
  const show = (x: number, y: number) => {
    const across = snap(x, note.offsetWidth, stage.clientWidth);
    const down = snap(y, note.offsetHeight, stage.clientHeight);
    left = across.value;
    top = down.value;
    note.style.transform = `translate(${left}px, ${top}px)`;
    guides.x.hidden = across.guide === undefined;
    guides.y.hidden = down.guide === undefined;
    guides.x.style.transform = `translateX(${across.guide ?? 0}px)`;
    guides.y.style.transform = `translateY(${down.guide ?? 0}px)`;
  };
  const settle = () => {
    guides.x.hidden = guides.y.hidden = true;
    write();
  };

  label.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    label.focus({ preventScroll: true });
    label.setPointerCapture(event.pointerId);
    const from = { x: event.clientX - left, y: event.clientY - top };
    const move = (moved: PointerEvent) => show(moved.clientX - from.x, moved.clientY - from.y);
    const end = () => {
      label.removeEventListener("pointermove", move);
      label.removeEventListener("lostpointercapture", end);
      settle();
    };
    label.addEventListener("pointermove", move);
    label.addEventListener("lostpointercapture", end);
  });
  label.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ];
    if (!by) return;
    event.preventDefault();
    // One step has to leave a line the note already sits on.
    const step = KEY_STEP + REACH;
    show(left + by[0]! * step, top + by[1]! * step);
    settle();
  });

  const layOut = () => {
    show(left, top);
    settle();
  };
  layOut();
  new ResizeObserver(layOut).observe(stage);

  createPilot(stage, async (hand) => {
    await hand.glide(() => centreOf(label));
    const stops = [
      () => [
        (stage.clientWidth - note.offsetWidth) / 2,
        (stage.clientHeight - note.offsetHeight) / 2,
      ],
      () => [
        stage.clientWidth - note.offsetWidth - EDGE,
        stage.clientHeight - note.offsetHeight - EDGE,
      ],
    ];
    for (const stop of stops) {
      const from = [left, top];
      const to = stop();
      await hand.tween(0, 1, 1300, (part) => {
        const eased = part * part * (3 - 2 * part);
        show(from[0]! + (to[0]! - from[0]!) * eased, from[1]! + (to[1]! - from[1]!) * eased);
        hand.follow(centreOf(label));
      });
      await hand.wait(500);
      settle();
      await hand.wait(500);
    }
  });
}
