import { createSignal } from "solid-js";
import { MOST_IMAGES, type Result } from "../../../src/protocol.ts";
import { upload } from "../api.ts";
import { setNotice } from "../state/notice.ts";
import { readable } from "./shrink.ts";

const filesIn = (data: DataTransfer | null) => [...(data?.files ?? [])];

// A message to an agent before it is sent: its text and the images added to it.
// `send` gets both, the images once all are uploaded, and the draft empties once
// they are accepted.
export function createDraft(send: (text: string, images: Promise<string[]>) => Promise<Result>) {
  const [text, setText] = createSignal("");
  const [images, setImages] = createSignal<string[]>([]);
  const [adding, setAdding] = createSignal(0);
  let added: Promise<void> = Promise.resolve();
  let isSending = false;

  async function addOne(file: File) {
    if (images().length >= MOST_IMAGES) {
      return setNotice(`A message takes up to ${MOST_IMAGES} images.`);
    }

    const result = await upload(await readable(file));
    if (!result.ok) return setNotice(`${file.name} was not added: ${result.reason}`);

    const { name } = result.data as { name: string };
    setImages((names) => (names.includes(name) ? names : [...names, name]));
  }

  // One after another, so that they stay in the order they were given.
  function add(files: File[]) {
    for (const file of files) {
      setAdding((count) => count + 1);
      added = added
        .then(() => addOne(file))
        .catch(() => setNotice(`${file.name} was not added. Try again.`))
        .finally(() => setAdding((count) => count - 1));
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (isSending || text().trim() === "") return;

    const sent = text();
    isSending = true;
    try {
      const result = await send(
        sent,
        added.then(() => images()),
      );
      if (!result.ok) return;

      // What was typed since is the start of the next message.
      setText((now) => (now === sent ? "" : now));
      setImages([]);
    } finally {
      isSending = false;
    }
  }

  // Text copied from a document can carry a picture of itself, and is text.
  function paste(event: ClipboardEvent) {
    const files = filesIn(event.clipboardData);
    if (files.length === 0 || event.clipboardData?.types.includes("text/plain")) return;

    event.preventDefault();
    add(files);
  }

  function dragOver(event: DragEvent) {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  }

  function drop(event: DragEvent) {
    const files = filesIn(event.dataTransfer);
    if (files.length === 0) return;

    event.preventDefault();
    add(files);
  }

  return {
    text,
    setText,
    images,
    add,
    remove: (name: string) => setImages((names) => names.filter((one) => one !== name)),
    isAdding: () => adding() > 0,
    isEmpty: () => text().trim() === "" && images().length === 0 && adding() === 0,
    // What the form of the draft listens to.
    form: {
      onSubmit: (event: SubmitEvent) => void submit(event),
      onPaste: paste,
      onDragOver: dragOver,
      onDrop: drop,
    },
  };
}

export type Draft = ReturnType<typeof createDraft>;
