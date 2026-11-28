import { createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import type { Step } from "../../../src/project/step.ts";

// The frame whose page is recording, and the steps it has told so far.
export const [recording, setRecording] = createSignal<string>();
export const [steps, setSteps] = createStore<Step[]>([]);

export function addStep(step: Step) {
  setSteps(steps.length, step);
}

export function removeStep(index: number) {
  setSteps((list) => list.filter((_, at) => at !== index));
}

// Moves a step one place up or down. The first cannot go up, nor the last down.
export function moveStep(index: number, by: -1 | 1) {
  const to = index + by;
  if (to < 0 || to >= steps.length) return;

  setSteps((list) => {
    const next = [...list];
    [next[index], next[to]] = [next[to]!, next[index]!];
    return next;
  });
}

export function clearSteps() {
  setSteps([]);
}

// What a step does, for a person to read.
export function describe(step: Step): string {
  const target = step.nth === undefined ? step.at : `${step.at} #${step.nth + 1}`;
  if (step.do === "fill") return `escribir "${step.value}" en ${target}`;
  if (step.do === "press") return `tecla ${step.key} en ${target}`;

  return `${step.do === "click" ? "clic" : "pasar el cursor"} en ${target}`;
}
