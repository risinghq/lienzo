import { createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import type { Step } from "../../../src/project/step.ts";

export const [recording, setRecording] = createSignal<string>();
export const [steps, setSteps] = createStore<Step[]>([]);

export function addStep(step: Step) {
  setSteps(steps.length, step);
}

export function removeStep(index: number) {
  setSteps((list) => list.filter((_, at) => at !== index));
}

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

// `place` is where people find the element the step is on.
export function describe(step: Step, place: string): string {
  const target = step.nth === undefined ? place : `${place} #${step.nth + 1}`;
  if (step.do === "fill") return `type "${step.value}" in ${target}`;
  if (step.do === "press") return `press ${step.key} in ${target}`;

  return `${step.do === "click" ? "click" : "hover"} ${target}`;
}
