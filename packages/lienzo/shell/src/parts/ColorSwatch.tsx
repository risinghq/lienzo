import { For } from "solid-js";
import { colorBranches } from "./colorValue.ts";
import styles from "./ColorSwatch.module.css";

export function ColorSwatch(props: { value: string }) {
  return (
    <span class={styles.swatch} aria-hidden="true">
      <For each={colorBranches(props.value)}>
        {(value) => <span class={styles.half} style={{ "background-color": value }} />}
      </For>
    </span>
  );
}
