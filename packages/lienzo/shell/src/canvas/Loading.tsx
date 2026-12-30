import { view } from "../state/view.ts";
import styles from "./Loading.module.css";

// Stands over a page until it draws. The first one waits for the dev server to
// start, which can take many seconds.
export function Loading(props: { path: string }) {
  return (
    <div class={styles.loading} data-frame-loading>
      <span class={`${styles.text} text-small`} style={{ transform: `scale(${1 / view().zoom})` }}>
        Loading {props.path}
      </span>
    </div>
  );
}
