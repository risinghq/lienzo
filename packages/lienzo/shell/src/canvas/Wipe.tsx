import { setSplit, split } from "../state/features/steps.ts";
import styles from "./Wipe.module.css";

const BY_KEY = 0.05;

// The line between the page as it was, on its left, and as it is now. `within`
// is the page it moves across.
export function Wipe(props: { within: () => HTMLElement }) {
  function follow(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { left, width } = props.within().getBoundingClientRect();
    setSplit((event.clientX - left) / width);
  }

  function press(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (event.button !== 0) return;
    // The canvas would select what is under it.
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function step(event: KeyboardEvent) {
    const by = { ArrowLeft: -BY_KEY, ArrowRight: BY_KEY }[event.key];
    if (by === undefined) return;

    event.preventDefault();
    event.stopPropagation();
    setSplit(split() + by);
  }

  return (
    <div
      class={styles.wipe}
      role="slider"
      tabindex="0"
      aria-label="Page as it was, against now"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={Math.round(split() * 100)}
      style={{ left: `${split() * 100}%` }}
      onPointerDown={press}
      onPointerMove={follow}
      onKeyDown={step}
    />
  );
}
