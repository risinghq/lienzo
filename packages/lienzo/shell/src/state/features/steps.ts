import {
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  createStore,
  flush,
  onCleanup,
  reconcile,
} from "solid-js";
import type { PageView, StepData } from "../../../../src/protocol.ts";
import { read, wantStepPicture } from "../../api.ts";
import { urlOf } from "../../server.ts";
import { frames, surfaces, type Frame } from "../frames/frames.ts";
import { layerFrame } from "../frames/layers.ts";
import { listed } from "../lib/listed.ts";
import { panel } from "../frames/panel.ts";
import { siteStorage, viewOf } from "./pictures.ts";
import { selectedFrames, selection } from "../frames/selection.ts";
import { fitFrames } from "../frames/view.ts";

// How long the history rests before the page is drawn as the last step left it.
const REST_MS = 1_000;

// Newest first, as the server lists them.
const [steps, setSteps] = createStore<StepData[]>([]);
const [problem, setProblem] = createSignal<string>();
const [isRead, setIsRead] = createSignal(false);
export { isRead, problem, steps };

// The step the files are as, unless they changed by hand since.
export const now = createRoot(() => createMemo(() => steps.find(({ undone }) => !undone)?.id));

export async function readSteps() {
  const { items, problem } = await listed<StepData>(read("history.list", {}));

  setProblem(problem);
  if (problem === undefined) setSteps(reconcile(items, "id"));
  setIsRead(true);
}

let rest: ReturnType<typeof setTimeout> | undefined;

function wantPicture() {
  const worked = frames.find(({ id }) => id === layerFrame());
  if (worked) wantStepPicture({ view: viewOf(worked), storage: siteStorage() });
}

const [changes, setChanges] = createSignal(0);

export function stepsChanged() {
  setChanges((count) => count + 1);
  clearTimeout(rest);
  rest = setTimeout(wantPicture, REST_MS);
}

export const pictureOfStep = ({ id, time, picture }: StepData) =>
  picture && urlOf(`step/${id}?${time}`);

// The step a person looks at, by its id.
const [shown, setShown] = createSignal<number>();
export { shown };

// Whether they look at the step beside the page as it is now, and how much of
// the page, from its left, shows as it was.
const [isComparing, setIsComparing] = createSignal(false);
const [split, setSplitTo] = createSignal(0.5);
export { isComparing, split };

export const setSplit = (share: number) => setSplitTo(Math.min(Math.max(share, 0), 1));

export function compare(is: boolean) {
  setIsComparing(is);
  setSplitTo(0.5);
}

export function backToNow() {
  setShown(undefined);
  compare(false);
}

// The frame that shows the past of a page: the one most like the picture.
function frameFor(view: PageView): Frame | undefined {
  const onPage = frames.filter(({ path }) => path === view.path);
  const isExact = (frame: Frame) => JSON.stringify(viewOf(frame)) === JSON.stringify(view);

  return onPage.find(isExact) ?? onPage.find(({ width }) => width === view.width) ?? onPage[0];
}

// What stands over a frame while a person looks at a step: the picture of the
// page after it. The last step has none, since the page itself shows it.
export type Past = { frame: string; step: number; time: number; source: string };

const past = createRoot(() =>
  createMemo((): Past | undefined => {
    const step = steps.find(({ id }) => id === shown() && id !== now());
    const frame = step?.picture && frameFor(step.picture);

    return (
      frame && { frame: frame.id, step: step.id, time: step.time, source: pictureOfStep(step)! }
    );
  }),
);

export const pastOn = (frame: string) => (past()?.frame === frame ? past() : undefined);
export const isInPast = () => past() !== undefined;

function isOnScreen(frame: string): boolean {
  const box = surfaces.get(frame)?.getBoundingClientRect();
  if (!box) return false;

  return (
    box.right > 0 && box.bottom > 0 && box.left < window.innerWidth && box.top < window.innerHeight
  );
}

export function showStep(id: number) {
  setShown(id);
  flush();

  const frame = past()?.frame;
  if (frame !== undefined && !isOnScreen(frame)) fitFrames([frame], 0);
}

createRoot(() => {
  // Read while the panel is open, and again with each step.
  const reading = () => ({ isOpen: panel() === "history", change: changes() });
  createEffect(reading, ({ isOpen }) => {
    if (isOpen) void readSteps();
  });

  // To select something is to work on the page as it is.
  const worked = () => [selection(), selectedFrames(), panel()];
  createEffect(worked, () => void backToNow(), { defer: true });

  onCleanup(() => clearTimeout(rest));
});
