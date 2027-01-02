import { createSignal, For, Show } from "solid-js";
import { Button } from "../parts/Button.tsx";
import { fileName, pictureUrl } from "../state/source/images.ts";
import styles from "./Images.module.css";

// A project can hold thousands, and each one is a request.
const AT_FIRST = 24;

type Take = (file: string, event: PointerEvent) => void;

function Tile(props: { file: string; isChosen: boolean; press?: Take; take: () => void }) {
  return (
    <li>
      <button
        type="button"
        class={styles.tile}
        title={props.file}
        aria-current={props.isChosen ? "true" : undefined}
        onPointerDown={(event) => props.press?.(props.file, event)}
        // Where a press can become a drag, the pointer takes it when it comes up.
        onClick={(event) => (!props.press || event.detail === 0) && props.take()}
      >
        <span class={styles.picture}>
          <img
            src={pictureUrl(props.file)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable="false"
          />
        </span>
        <span class={styles.name}>{fileName(props.file)}</span>
      </button>
    </li>
  );
}

// The project's images as small pictures. `press` hears the pointer go down on
// one, for a place where an image can be dragged out.
export function Images(props: {
  files: string[];
  chosen?: string | null;
  press?: Take;
  take: (file: string) => void;
}) {
  const [hasAll, setHasAll] = createSignal(false);
  const shown = () => (hasAll() ? props.files : props.files.slice(0, AT_FIRST));

  return (
    <>
      <ul class={styles.grid} data-images>
        <For each={shown()}>
          {(file) => (
            <Tile
              file={file}
              isChosen={file === props.chosen}
              press={props.press}
              take={() => props.take(file)}
            />
          )}
        </For>
      </ul>
      <Show when={shown().length < props.files.length}>
        <Button class="mt-2 w-full" onClick={() => setHasAll(true)}>
          Show all {props.files.length}
        </Button>
      </Show>
    </>
  );
}
