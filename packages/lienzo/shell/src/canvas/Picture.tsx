import { onCleanup } from "solid-js";
import { wake } from "../state/lib/awaited.ts";
import { openInPage } from "../state/frames/contextMenu.ts";
import { selectAt } from "../state/frames/pick.ts";
import { isStill } from "../state/frames/tier.ts";
import styles from "./Picture.module.css";

// How long the pointer rests on a picture before the page starts for it.
const REST_MS = 100;

// Stands for the page of a frame that does not run. What a person does on it
// starts the page, which answers as soon as it is ready.
export function Picture(props: {
  frame: string;
  source: string;
  isWaking: boolean;
  onShown(isShown: boolean): void;
}) {
  let image!: HTMLImageElement;
  let rest: ReturnType<typeof setTimeout> | undefined;

  const stopRest = () => clearTimeout(rest);

  function onPointerMove() {
    stopRest();
    if (!isStill()) rest = setTimeout(() => wake(props.frame), REST_MS);
  }

  // Loaded is not drawn yet, and the page behind it goes once it shows.
  const onLoad = () =>
    void image.decode().then(
      () => props.onShown(true),
      () => {},
    );

  onCleanup(() => {
    stopRest();
    props.onShown(false);
  });

  return (
    <img
      ref={image}
      class={[styles.picture, { [styles.waking!]: props.isWaking }]}
      data-frame-picture
      src={props.source}
      alt=""
      draggable="false"
      onLoad={onLoad}
      onPointerMove={onPointerMove}
      onPointerLeave={stopRest}
      onClick={(event) => void selectAt(props.frame, event)}
      onContextMenu={(event) => {
        event.preventDefault();
        void openInPage(props.frame, event);
      }}
    />
  );
}
