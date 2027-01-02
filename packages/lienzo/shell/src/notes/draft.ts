import { createSignal } from "solid-js";
import { MOST_ATTACHED, type Result } from "../../../src/protocol.ts";
import { uploadFile, uploadImage } from "../api.ts";
import { readable } from "../lib/shrink.ts";
import { setNotice } from "../state/link/notice.ts";

const filesIn = (data: DataTransfer | null) => [...(data?.files ?? [])];

async function upload(file: File): Promise<Result> {
  const image = await readable(file);

  return image ? uploadImage(image) : uploadFile(file);
}

// A message to an agent before it is sent: its text, and the names of the images
// and files added to it. `send` gets both, the names once all are uploaded, and
// the draft empties once they are accepted.
// `begun` hears that the person goes to write it.
export function createDraft(
  send: (text: string, attached: Promise<string[]>) => Promise<Result>,
  begun?: () => void,
) {
  const [text, setText] = createSignal("");
  const [attached, setAttached] = createSignal<string[]>([]);
  const [adding, setAdding] = createSignal(0);
  let added: Promise<void> = Promise.resolve();
  const [isSending, setIsSending] = createSignal(false);

  async function addOne(file: File) {
    if (attached().length >= MOST_ATTACHED) {
      return setNotice(`A message takes up to ${MOST_ATTACHED} images and files.`);
    }

    const result = await upload(file);
    if (!result.ok) return setNotice(`${file.name} was not added: ${result.reason}`);

    const { name } = result.data as { name: string };
    setAttached((names) => (names.includes(name) ? names : [...names, name]));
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
    if (isSending() || text().trim() === "") return;

    const sent = text();
    setIsSending(true);
    try {
      const result = await send(
        sent,
        added.then(() => attached()),
      );
      if (!result.ok) return;

      // What was typed since is the start of the next message.
      setText((now) => (now === sent ? "" : now));
      setAttached([]);
    } finally {
      setIsSending(false);
    }
  }

  // Text copied from a document can carry a picture of itself, and is text.
  function paste(event: ClipboardEvent) {
    const files = filesIn(event.clipboardData);
    const hasText = event.clipboardData?.types.includes("text/plain");
    if (hasText && files.every(({ type }) => type.startsWith("image/"))) return;
    if (files.length === 0) return;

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
    attached,
    add,
    remove: (name: string) => setAttached((names) => names.filter((one) => one !== name)),
    isSending,
    isAdding: () => adding() > 0,
    isEmpty: () => text().trim() === "" && attached().length === 0 && adding() === 0,
    // What the field for its text needs, so that the browser says when it is empty.
    field: { required: true, pattern: ".*\\S.*" },
    // What the form of the draft listens to.
    form: {
      onFocusIn: () => begun?.(),
      onSubmit: (event: SubmitEvent) => void submit(event),
      onPaste: paste,
      onDragOver: dragOver,
      onDrop: drop,
    },
  };
}

export type Draft = ReturnType<typeof createDraft>;
