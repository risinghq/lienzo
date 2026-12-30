import { createSignal, createStore } from "solid-js";
import type { Step } from "../../../src/project/step.ts";

export const [recording, setRecording] = createSignal<string>();
export const [steps, setSteps] = createStore<Step[]>([]);

export function addStep(step: Step) {
  setSteps((list) => {
    list.push(step);
  });
}

export function removeStep(index: number) {
  setSteps((list) => {
    list.splice(index, 1);
  });
}

export function moveStep(index: number, by: -1 | 1) {
  const to = index + by;
  if (to < 0 || to >= steps.length) return;

  setSteps((list) => {
    const [step] = list.splice(index, 1);
    list.splice(to, 0, step!);
  });
}

export function clearSteps() {
  setSteps(() => []);
}

// `place` is where people find the element the step is on.
export function describe(step: Step, place: string): string {
  const target = step.nth === undefined ? place : `${place} #${step.nth + 1}`;
  if (step.do === "fill") return `type "${step.value}" in ${target}`;
  if (step.do === "press") return `press ${step.key} in ${target}`;

  return `${step.do === "click" ? "click" : "hover"} ${target}`;
}
