import { clockOf } from "../parts/clock.ts";
import type { Past } from "../state/steps.ts";
import { view } from "../state/view.ts";
import styles from "./PastPage.module.css";

// Stands over the page of a frame while a person looks at a step of the history.
export function PastPage(props: { past: Past }) {
  return (
    <div
      class={styles.past}
      style={{ "--outline-width": `${2 / view().zoom}px` }}
      data-frame-past={props.past.step}
    >
      <img class={styles.picture} src={props.past.source} alt="" draggable="false" />
      <span class={`${styles.label} text-small`} style={{ transform: `scale(${1 / view().zoom})` }}>
        As it was at {clockOf(props.past.time)}
      </span>
    </div>
  );
}
