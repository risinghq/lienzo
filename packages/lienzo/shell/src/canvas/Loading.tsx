import { Spinner } from "@risinghq/ui/solid/elements";
import { Show } from "solid-js";
import { view } from "../state/view.ts";
import styles from "./Loading.module.css";

// Stands over a page until it draws. The first one waits for the dev server to
// start, which can take many seconds.
export function Loading(props: { path: string; hasFailed: boolean }) {
  return (
    <div class={styles.loading} data-frame-loading={props.hasFailed ? undefined : ""}>
      <span class={`${styles.text} text-small`} style={{ transform: `scale(${1 / view().zoom})` }}>
        <Show when={!props.hasFailed} fallback={`${props.path} did not load`}>
          <Spinner aria-hidden="true" />
          Loading {props.path}
        </Show>
      </span>
    </div>
  );
}
