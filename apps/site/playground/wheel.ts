// Inside another page, the wheel scrolls that page until a press on the canvas.
// It does again once the pointer leaves or something else is pressed.
const AWAKE = "data-awake";
const isEmbedded = window !== window.top;

const windows = new Set<Window>();
let isAwake = !isEmbedded;

function setAwake(awake: boolean) {
  isAwake = awake;
  for (const one of windows) one.document.documentElement.toggleAttribute(AWAKE, awake);
}

const sleep = () => setAwake(false);

// Hears the wheel of this window before the canvas does. A pinch, which arrives
// as a wheel with ctrl, always zooms the canvas.
export function shareWheel(one: Window) {
  windows.add(one);
  one.document.documentElement.toggleAttribute(AWAKE, isAwake);
  one.addEventListener("pagehide", () => windows.delete(one));

  one.addEventListener("pointerdown", () => setAwake(true), { capture: true });
  one.addEventListener(
    "wheel",
    (event) => {
      if (!isAwake && !event.ctrlKey) event.stopImmediatePropagation();
    },
    { capture: true },
  );
}

if (isEmbedded) {
  document.documentElement.addEventListener("pointerleave", sleep);
  // A press in a frame of the canvas takes the focus from this window too.
  window.addEventListener("blur", () => {
    if (!(document.activeElement instanceof HTMLIFrameElement)) sleep();
  });
}
