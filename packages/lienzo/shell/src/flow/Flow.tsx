import { createSignal, For, Show } from "solid-js";
import { apply } from "../state/edits.ts";
import { frames } from "../state/frames.ts";
import { ask } from "../state/pages.ts";
import {
  clearSteps,
  describe,
  moveStep,
  recording,
  removeStep,
  setRecording,
  steps,
} from "../state/recorder.ts";

const button = "rounded border border-line px-2 py-1 hover:border-muted disabled:opacity-50";

// Records a flow in one of the canvas's frames: what the person clicks and
// types there becomes steps, which save as a frame of lienzo.json.
export function Flow() {
  const [chosen, setChosen] = createSignal<string>();
  const [name, setName] = createSignal("");
  const [problem, setProblem] = createSignal<string>();
  const [saving, setSaving] = createSignal(false);
  const frame = () => frames.find((one) => one.id === (recording() ?? chosen() ?? frames[0]?.id));

  async function toggle() {
    const target = frame();
    if (!target) return;

    const on = recording() === undefined;
    setProblem(undefined);
    if (on) clearSteps();
    setRecording(on ? target.id : undefined);
    await ask(target.id, "record", { on });
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const target = frame();
    if (!target) return;

    setSaving(true);
    const result = await apply("frame.add", {
      id: name().trim(),
      path: target.path,
      steps: JSON.stringify(steps),
      width: String(target.width),
      height: String(target.height),
    });
    setSaving(false);

    if (result.ok) {
      setName("");
      clearSteps();
    } else setProblem(result.reason);
  }

  return (
    <div data-flow>
      <div class="border-b border-line px-3 py-2">
        <select
          aria-label="Frame"
          class="w-full rounded border border-line bg-raised px-2 py-1.5"
          disabled={recording() !== undefined}
          value={frame()?.id}
          onChange={(event) => setChosen(event.currentTarget.value)}
        >
          <For each={frames}>
            {(one) => (
              <option value={one.id}>
                {one.path} {one.width}×{one.height}
              </option>
            )}
          </For>
        </select>
        <button class={`mt-2 ${button}`} disabled={!frame()} onClick={() => void toggle()}>
          {recording() === undefined ? "Grabar" : "Detener"}
        </button>
      </div>

      <Show
        when={steps.length > 0}
        fallback={
          <p class="px-3 py-4 text-muted">
            Pulsa Grabar y usa la página: cada clic, texto y tecla es un paso.
          </p>
        }
      >
        <ol class="border-b border-line">
          <For each={steps}>
            {(step, index) => (
              <li data-step class="flex items-center gap-1 border-b border-line px-3 py-1.5">
                <span class="min-w-0 flex-1 break-all">{describe(step)}</span>
                <button
                  aria-label="Subir"
                  class="px-1 disabled:opacity-30"
                  disabled={index() === 0}
                  onClick={() => moveStep(index(), -1)}
                >
                  ↑
                </button>
                <button
                  aria-label="Bajar"
                  class="px-1 disabled:opacity-30"
                  disabled={index() === steps.length - 1}
                  onClick={() => moveStep(index(), 1)}
                >
                  ↓
                </button>
                <button aria-label="Quitar" class="px-1" onClick={() => removeStep(index())}>
                  ×
                </button>
              </li>
            )}
          </For>
        </ol>

        <form class="px-3 py-2" onSubmit={(event) => void save(event)}>
          <input
            name="id"
            aria-label="Nombre del frame"
            placeholder="Nombre del frame"
            class="w-full rounded border border-line bg-raised px-2 py-1.5 outline-none focus:border-accent"
            value={name()}
            onInput={(event) => setName(event.currentTarget.value)}
          />
          <button
            class={`mt-2 ${button}`}
            disabled={saving() || recording() !== undefined || name().trim() === ""}
          >
            Guardar como frame
          </button>
          <Show when={problem()}>{(reason) => <p class="mt-2 text-removed">{reason()}</p>}</Show>
        </form>
      </Show>
    </div>
  );
}
