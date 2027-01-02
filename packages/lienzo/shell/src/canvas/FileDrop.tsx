import { onSettled, Show } from "solid-js";
import { imagesIn, keep } from "../state/source/images.ts";
import { filesCame, filesLeft, isOverCanvas } from "../state/features/file-drag.ts";
import {
  cancelMoving,
  imageItem,
  letGoThere,
  moveOver,
  startMoving,
} from "../state/gestures/moving.ts";
import { setNotice } from "../state/link/notice.ts";
import { frameBeneath } from "../state/frames/point.ts";

const holdsFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

// Takes a file dragged from outside the browser, so that an image dropped on a
// page goes into its code there. The browser would open the file instead.
export function FileDrop() {
  let dropped = Promise.withResolvers<File | undefined>();

  function enter(event: DragEvent) {
    if (!holdsFiles(event)) return;

    event.preventDefault();
    filesCame();
  }

  // Nothing is entered when the pointer leaves the window.
  function leave(event: DragEvent) {
    if (event.relatedTarget === null) filesLeft();
  }

  function refuse(event: DragEvent) {
    if (!holdsFiles(event) || event.defaultPrevented) return;

    event.preventDefault();
    event.dataTransfer!.dropEffect = "none";
  }

  // The browser tells what a file is only once it is dropped.
  function begin() {
    dropped = Promise.withResolvers();
    const { promise } = dropped;
    const picture = async () => {
      const file = await promise;
      return file && keep(file);
    };
    startMoving({ item: imageItem(picture) }, frameBeneath);
  }

  function over(event: DragEvent) {
    event.preventDefault();
    event.dataTransfer!.dropEffect = "copy";
    moveOver(event, false);
  }

  async function drop(event: DragEvent) {
    event.preventDefault();
    filesLeft();

    const [image] = imagesIn(event.dataTransfer);
    if (!image) {
      cancelMoving();
      setNotice("Only an image goes on a page.");
      return;
    }

    dropped.resolve(image);
    if (!(await letGoThere(false))) setNotice("Drop the image on a page, where a line shows.");
  }

  onSettled(() => {
    const listening = new AbortController();
    const { signal } = listening;
    window.addEventListener("dragenter", enter, { signal });
    window.addEventListener("dragleave", leave, { signal });
    window.addEventListener("dragover", refuse, { signal });
    window.addEventListener("drop", filesLeft, { signal });

    return () => listening.abort();
  });

  return (
    <Show when={isOverCanvas()}>
      <div
        class="fixed inset-0 z-10"
        data-file-drop
        onDragEnter={begin}
        onDragOver={over}
        onDragLeave={cancelMoving}
        onDrop={(event) => void drop(event)}
      />
    </Show>
  );
}
