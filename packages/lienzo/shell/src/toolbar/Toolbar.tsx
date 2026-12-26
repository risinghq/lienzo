import Plus from "lucide-solid/icons/plus";
import Redo from "lucide-solid/icons/redo-2";
import SquareDashed from "lucide-solid/icons/square-dashed-mouse-pointer";
import Undo from "lucide-solid/icons/undo-2";
import { For, Show } from "solid-js";
import { IconButton } from "../parts/IconButton.tsx";
import { TextField } from "../parts/TextField.tsx";
import mark from "../parts/mark.svg";
import { isDrawing, setIsDrawing, stopDrawing } from "../state/area.ts";
import { stepBack, stepForward } from "../state/edits.ts";
import { addFrame } from "../state/frames.ts";
import { info } from "../state/project.ts";
import { stories, storyPath } from "../state/stories.ts";
import { fit, view } from "../state/view.ts";

const WIDTHS = [390, 768, 1280, 1536];

// The page to open and how wide, read as one address.
function AddFrame() {
  let path!: HTMLInputElement;
  let width!: HTMLSelectElement;

  function submit(event: SubmitEvent) {
    event.preventDefault();

    addFrame(path.value.trim() || "/", Number(width.value));
    queueMicrotask(fit);
  }

  return (
    <form
      class="flex h-7 items-center divide-x divide-line rounded-md border border-line bg-raised focus-within:border-accent"
      onSubmit={submit}
    >
      <TextField
        mono
        ref={path}
        name="path"
        value="/"
        aria-label="Page path"
        class="h-full w-52 rounded-r-none border-0 bg-transparent py-0 text-small"
      />

      <Show when={stories().length > 0}>
        <select
          name="story"
          aria-label="Story"
          class="select h-full w-40 rounded-none border-y-0 border-l-0 bg-transparent py-0"
          onChange={(event) => {
            const id = event.currentTarget.value;
            path.value = id === "" ? "/" : storyPath(id);
          }}
        >
          <option value="">Story…</option>
          <For each={stories()}>
            {(story) => (
              <option value={story.id}>
                {story.title} / {story.name}
              </option>
            )}
          </For>
        </select>
      </Show>

      <select
        ref={width}
        name="width"
        aria-label="Frame width"
        class="select h-full w-24 rounded-none border-y-0 border-l-0 bg-transparent py-0"
      >
        <For each={WIDTHS}>{(option) => <option value={option}>{option} px</option>}</For>
      </select>

      <button
        type="submit"
        class="flex h-full items-center gap-1 rounded-r-md pr-2.5 pl-2 font-medium hover:bg-line"
      >
        <Plus size={14} aria-hidden="true" />
        Add frame
      </button>
    </form>
  );
}

export function Toolbar() {
  return (
    <header class="z-20 grid h-11 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-line bg-panel px-3">
      <div class="flex min-w-0 items-center gap-2">
        <img src={mark} alt="" class="size-4" />
        <span class="font-semibold">lienzo</span>
        <span class="text-line" aria-hidden="true">
          /
        </span>
        <span class="truncate text-muted">{info()?.name}</span>
      </div>

      <AddFrame />

      <div class="flex items-center justify-end gap-0.5">
        <IconButton
          icon={SquareDashed}
          label="Draw an area"
          title="Draw a box on a page and write what should change in it (A)"
          aria-pressed={isDrawing()}
          onClick={() => (isDrawing() ? stopDrawing() : setIsDrawing(true))}
        />

        <span class="mx-1.5 h-4 w-px bg-line" />

        <IconButton icon={Undo} label="Undo" keys="Ctrl Z" onClick={stepBack} />
        <IconButton icon={Redo} label="Redo" keys="Ctrl Shift Z" onClick={stepForward} />

        <span class="mx-1.5 h-4 w-px bg-line" />

        <button
          type="button"
          class="h-7 w-14 rounded-md text-muted tabular-nums hover:bg-raised hover:text-ink"
          title="Fit to window"
          onClick={fit}
        >
          {Math.round(view().zoom * 100)}%
        </button>
      </div>
    </header>
  );
}
