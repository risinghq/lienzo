import { For, Show } from "solid-js";
import { Button } from "../parts/Button.tsx";
import { TextField } from "../parts/TextField.tsx";
import { isDrawing, setIsDrawing, stopDrawing } from "../state/area.ts";
import { stepBack, stepForward } from "../state/edits.ts";
import { addFrame } from "../state/frames.ts";
import { info } from "../state/project.ts";
import { stories, storyPath } from "../state/stories.ts";
import { fit, view } from "../state/view.ts";

const WIDTHS = [390, 768, 1280, 1536];

function AddFrame() {
  let path!: HTMLInputElement;
  let width!: HTMLSelectElement;

  function submit(event: SubmitEvent) {
    event.preventDefault();

    addFrame(path.value.trim() || "/", Number(width.value));
    queueMicrotask(fit);
  }

  return (
    <form class="ml-6 flex items-center gap-1" onSubmit={submit}>
      <TextField
        mono
        ref={path}
        name="path"
        value="/"
        aria-label="Page path"
        class="w-40 py-1"
        style={{ "font-size": "12px" }}
      />

      <Show when={stories().length > 0}>
        <select
          name="story"
          aria-label="Story"
          class="w-44 rounded border border-line bg-raised px-1 py-1"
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
        class="rounded border border-line bg-raised px-1 py-1"
      >
        <For each={WIDTHS}>{(option) => <option value={option}>{option} px</option>}</For>
      </select>

      <Button type="submit">Add frame</Button>
    </form>
  );
}

const quiet = "rounded border-transparent hover:bg-line";

export function Toolbar() {
  return (
    <header class="z-20 flex h-11 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <span class="font-semibold">lienzo</span>
      <span class="text-muted">{info()?.name}</span>

      <AddFrame />

      <div class="ml-auto flex items-center gap-1">
        <Button
          class={isDrawing() ? "rounded border-accent text-accent" : quiet}
          title="A. Draw a box on a page and write what should change in it."
          aria-pressed={isDrawing()}
          onClick={() => (isDrawing() ? stopDrawing() : setIsDrawing(true))}
        >
          Draw an area
        </Button>

        <Button class={quiet} title="Ctrl Z" onClick={stepBack}>
          Undo
        </Button>

        <Button class={quiet} title="Ctrl Shift Z" onClick={stepForward}>
          Redo
        </Button>

        <Button class={`${quiet} font-mono`} title="Fit to window" onClick={fit}>
          {Math.round(view().zoom * 100)}%
        </Button>
      </div>
    </header>
  );
}
