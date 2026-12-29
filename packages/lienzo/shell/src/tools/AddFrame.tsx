import Plus from "lucide-solid/icons/plus";
import { For, Show } from "solid-js";
import { Button } from "../parts/Button.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { TextField } from "../parts/TextField.tsx";
import { addFrame } from "../state/frames.ts";
import { stories, storyPath } from "../state/stories.ts";
import { STILL_BELOW_ZOOM } from "../state/tier.ts";
import { fitFrames } from "../state/view.ts";

const SCREENS = [
  { name: "Phone", width: 390 },
  { name: "Tablet", width: 768 },
  { name: "Laptop", width: 1280 },
  { name: "Desktop", width: 1536 },
];

// A story is a page too: choosing one writes its path.
function StoryField(props: { choose: (path: string) => void }) {
  return (
    <label class="mt-2 block">
      <span class="text-small text-muted">Story</span>
      <select
        name="story"
        aria-label="Story"
        class="select mt-1"
        onChange={(event) => {
          const id = event.currentTarget.value;
          props.choose(id === "" ? "/" : storyPath(id));
        }}
      >
        <option value="">No story</option>
        <For each={stories()}>
          {(story) => (
            <option value={story.id}>
              {story.title} / {story.name}
            </option>
          )}
        </For>
      </select>
    </label>
  );
}

// Opens a page of the project on the canvas: which one, and on which screen.
export function AddFrame() {
  let popover!: HTMLDivElement;
  let path!: HTMLInputElement;

  function add(width: number) {
    const added = addFrame(path.value.trim() || "/", width);

    popover.hidePopover();
    queueMicrotask(() => fitFrames([added], STILL_BELOW_ZOOM));
  }

  return (
    <>
      <IconButton
        icon={Plus}
        label="Add frame"
        title="Open a page in a new frame"
        popovertarget="add-frame"
      />

      <div
        ref={popover}
        id="add-frame"
        popover="auto"
        class="popover tool-popover w-72 p-3"
        // The canvas has shortcuts on the window: Escape there drops the selection.
        on:keydown={(event: KeyboardEvent) => event.stopPropagation()}
        on:toggle={(event: ToggleEvent) => event.newState === "open" && path.select()}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            add(SCREENS[2]!.width);
          }}
        >
          <label class="block">
            <span class="text-small text-muted">Page</span>
            <TextField
              ref={path}
              name="path"
              value="/"
              aria-label="Page path"
              autofocus
              class="mt-1"
            />
          </label>

          <Show when={stories().length > 0}>
            <StoryField choose={(chosen) => (path.value = chosen)} />
          </Show>

          <div role="group" aria-label="Screen" class="mt-3 grid grid-cols-2 gap-1.5">
            <For each={SCREENS}>
              {({ name, width }) => (
                <Button class="justify-between" onClick={() => add(width)}>
                  {name}
                  <span class="font-normal text-muted tabular-nums">{width}</span>
                </Button>
              )}
            </For>
          </div>
        </form>
      </div>
    </>
  );
}
