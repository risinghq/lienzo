import { ATTRIBUTE } from "../protocol.ts";
import { elementAt } from "./hit.ts";
import type { Box, Events, Ref } from "./protocol.ts";
import { nextFrame } from "./still.ts";

type Told = Events["pointer"];
type Page = {
  refOf(node: Element): Ref | null;
  boxOf(node: Element): Box | null;
  tell(pointer: Told): void;
};

const share = (at: number, from: number, length: number) =>
  length > 0 ? Math.min(1, Math.max(0, (at - from) / length)) : 0;

// Tells where the pointer is while someone else is at the canvas. It is told as
// a part of an element, which another screen draws elsewhere and at another
// size.
export function pointerIn({ refOf, boxOf, tell }: Page) {
  let isOn = false;
  let isAsked = false;
  let last: { x: number; y: number } | undefined;

  function found(): Told {
    const under = last && elementAt(last);
    if (!last || !under) return null;

    // The element that is stamped can be one around what is under the pointer.
    const node = under.closest(`[${ATTRIBUTE}]`) ?? under;
    const [ref, box] = [refOf(node), boxOf(node)];
    if (!ref || !box) return null;

    return { ref, x: share(last.x, box.x, box.width), y: share(last.y, box.y, box.height) };
  }

  // Once a frame at most, however often the pointer moves.
  function tellSoon() {
    if (!isOn || isAsked) return;
    isAsked = true;

    nextFrame(() => {
      isAsked = false;
      if (isOn) tell(found());
    });
  }

  function move(point: typeof last) {
    last = point;
    tellSoon();
  }

  document.addEventListener("mousemove", ({ clientX, clientY }) =>
    move({ x: clientX, y: clientY }),
  );
  document.addEventListener("mouseleave", () => move(undefined));
  // Another element comes under a pointer that is still.
  addEventListener("scroll", tellSoon, { passive: true });

  return function point({ on }: { on: boolean }): null {
    isOn = on;
    tellSoon();

    return null;
  };
}
