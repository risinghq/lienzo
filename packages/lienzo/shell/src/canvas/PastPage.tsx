import { Show } from "solid-js";
import { clockOf } from "../parts/clock.ts";
import { isComparing, split, type Past } from "../state/features/steps.ts";
import { view } from "../state/frames/view.ts";
import styles from "./PastPage.module.css";
import { Wipe } from "./Wipe.tsx";

// Stands over the page of a frame while a person looks at a step of the history.
export function PastPage(props: { past: Past }) {
  let page!: HTMLDivElement;
  const clip = () => (isComparing() ? `inset(0 ${(1 - split()) * 100}% 0 0)` : undefined);

  return (
    <div
      ref={page}
      class={styles.past}
      style={{ "--px": `${1 / view().zoom}px`, "--label-scale": 1 / view().zoom }}
      data-frame-past={props.past.step}
    >
      <div class={styles.then} style={{ "clip-path": clip() }}>
        <img class={styles.picture} src={props.past.source} alt="" draggable="false" />
        <span class={`${styles.label} ${styles.left} text-small`}>
          {isComparing() ? "Then" : `As it was at ${clockOf(props.past.time)}`}
        </span>
      </div>

      <Show when={isComparing()}>
        <span class={`${styles.label} ${styles.right} text-small`}>Now</span>
        <Wipe within={() => page} />
      </Show>
    </div>
  );
}
