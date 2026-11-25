import { createResource, For, Show } from "solid-js";
import type { StoryData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { stepBack, stepForward } from "../state/edits.ts";
import { addFrame } from "../state/frames.ts";
import { info } from "../state/project.ts";
import { fit, view } from "../state/view.ts";

const WIDTHS = [390, 768, 1280, 1536];

async function readStories(): Promise<StoryData[]> {
  const result = await run("story.list", {});

  return result.ok ? (result.data as StoryData[]) : [];
}

// Storybook's preview page draws one story alone, without its manager around it.
function storyPath(id: string) {
  return id === "" ? "/" : `/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`;
}

function AddFrame() {
  let path!: HTMLInputElement;
  let width!: HTMLSelectElement;

  // A project without Storybook refuses story.list, and the picker stays hidden.
  const [stories] = createResource(readStories);

  function submit(event: SubmitEvent) {
    event.preventDefault();

    addFrame(path.value.trim() || "/", Number(width.value));

    // The new frame has no size until Solid draws it.
    queueMicrotask(fit);
  }

  return (
    <form class="ml-6 flex items-center gap-1" onSubmit={submit}>
      <input
        ref={path}
        name="path"
        value="/"
        aria-label="Ruta de la página"
        spellcheck={false}
        class="w-40 rounded border border-line bg-white px-2 py-1 font-mono outline-none focus:border-accent"
        style={{ "font-size": "12px" }}
      />

      <Show when={(stories.latest ?? []).length > 0}>
        <select
          name="story"
          aria-label="Historia"
          class="w-44 rounded border border-line bg-white px-1 py-1"
          onChange={(event) => (path.value = storyPath(event.currentTarget.value))}
        >
          <option value="">Historia…</option>
          <For each={stories.latest}>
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
        aria-label="Ancho del marco"
        class="rounded border border-line bg-white px-1 py-1"
      >
        <For each={WIDTHS}>{(option) => <option value={option}>{option} px</option>}</For>
      </select>

      <button class="rounded border border-line px-2 py-1 hover:border-muted">Añadir marco</button>
    </form>
  );
}

export function Toolbar() {
  return (
    <header class="z-20 flex h-11 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <span class="font-semibold">lienzo</span>
      <span class="text-muted">{info()?.name}</span>

      <AddFrame />

      <div class="ml-auto flex items-center gap-1">
        <button class="rounded px-2 py-1 hover:bg-line" title="Ctrl Z" onClick={stepBack}>
          Deshacer
        </button>

        <button class="rounded px-2 py-1 hover:bg-line" title="Ctrl Mayús Z" onClick={stepForward}>
          Rehacer
        </button>

        <button
          class="rounded px-2 py-1 font-mono hover:bg-line"
          title="Ajustar a la ventana"
          onClick={fit}
        >
          {Math.round(view().zoom * 100)}%
        </button>
      </div>
    </header>
  );
}
