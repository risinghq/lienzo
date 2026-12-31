import type { Step } from "../project/step.ts";
import { ATTRIBUTE, type WindowPlay } from "../protocol.ts";
import { requestsSettle } from "./data.ts";
import { targetOf } from "./target.ts";
import { keepState, windowState } from "./window-state.ts";

// Plays a saved flow once the page has loaded, and leaves the page as the last
// step did. The window's name holds how far it got, so when a step opens
// another page, the flow goes on there.

// How long an element may take to appear.
const APPEARS_MS = 5_000;
const LOOK_MS = 50;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Whether the element's framework listens to it. A server sends the page drawn,
// and a click before its scripts take it over is lost.
function isAlive(node: Element): boolean {
  if (node.closest("astro-island[ssr]")) return false;
  if (!("next" in window)) return true;

  return Object.keys(node).some((key) => key.startsWith("__react"));
}

async function appears(step: Step): Promise<Element | null> {
  const until = performance.now() + APPEARS_MS;
  let node = targetOf(ATTRIBUTE, step);

  while ((!node || !isAlive(node)) && performance.now() < until) {
    await pause(LOOK_MS);
    node = targetOf(ATTRIBUTE, step);
  }

  return node;
}

function pointAt(node: Element, types: string[]) {
  const { left, top, width, height } = node.getBoundingClientRect();
  const init = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: left + width / 2,
    clientY: top + height / 2,
  };

  for (const type of types) {
    const event = type.startsWith("pointer")
      ? new PointerEvent(type, { ...init, pointerType: "mouse", pointerId: 1, isPrimary: true })
      : new MouseEvent(type, init);
    node.dispatchEvent(event);
  }
}

const hover = (node: Element) =>
  pointAt(node, ["pointerover", "mouseover", "pointermove", "mousemove"]);

function click(node: Element) {
  hover(node);
  pointAt(node, ["pointerdown", "mousedown", "pointerup", "mouseup"]);

  if (node instanceof HTMLElement) node.click();
  else pointAt(node, ["click"]);
}

// React replaces the setter of `value` on each field, and takes a value written
// past it as typed.
function fill(node: Element, value: string) {
  const field = node.matches("input, textarea") ? node : node.querySelector("input, textarea");
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;

  const kind = field instanceof HTMLInputElement ? HTMLInputElement : HTMLTextAreaElement;
  Object.getOwnPropertyDescriptor(kind.prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new InputEvent("input", { bubbles: true, data: value }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

// The browser submits a form or follows a link on Enter only for a person's
// key, so that is done here.
function press(node: Element, key: string) {
  const init = { key, code: key, bubbles: true, cancelable: true, composed: true };
  const isAllowed = node.dispatchEvent(new KeyboardEvent("keydown", init));

  if (isAllowed && key === "Enter") {
    if (node instanceof HTMLInputElement) node.form?.requestSubmit();
    else if (node instanceof HTMLElement && node.matches("button, a[href]")) node.click();
  }

  node.dispatchEvent(new KeyboardEvent("keyup", init));
}

function act(node: Element, step: Step) {
  if (step.do === "click") click(node);
  else if (step.do === "fill") fill(node, step.value);
  else if (step.do === "press") press(node, step.key);
  else hover(node);
}

function isReload(): boolean {
  const [entry] = performance.getEntriesByType("navigation");

  return (entry as PerformanceNavigationTiming | undefined)?.type === "reload";
}

const hasLoaded = () =>
  new Promise<void>((resolve) => {
    if (document.readyState === "complete") resolve();
    else addEventListener("load", () => resolve(), { once: true });
  });

const keep = (play: WindowPlay) => keepState({ ...windowState(), play });

// `stopped` hears the number of the step whose element is not on the page.
export async function playFlow(stopped: (step: number) => void) {
  const play = windowState()?.play;
  if (!play) return;

  // A page that loads again, as after an edit, plays from the start.
  if (isReload()) {
    Object.assign(play, { done: 0, isOver: false });
    keep(play);

    const start = new URL(play.path, location.origin);
    if (start.pathname !== location.pathname) return location.replace(start.href);
  }
  if (play.isOver) return;

  await hasLoaded();
  for (let index = play.done; index < play.steps.length; index++) {
    const step = play.steps[index]!;
    // What the page asks for, it asks after the event.
    await pause(LOOK_MS);
    await requestsSettle();

    const node = await appears(step);
    if (!node) {
      keep({ ...play, done: index, isOver: true });
      return stopped(index + 1);
    }

    // Before the step, which can take the page away.
    keep({ ...play, done: index + 1 });
    act(node, step);
  }

  await pause(LOOK_MS);
  await requestsSettle();
  keep({ ...play, done: play.steps.length, isOver: true });
}
