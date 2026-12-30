import ArrowDown from "lucide-solid/icons/arrow-down";
import ArrowUp from "lucide-solid/icons/arrow-up";
import Circle from "lucide-solid/icons/circle";
import Square from "lucide-solid/icons/square";
import X from "lucide-solid/icons/x";
import { createSignal, For, Show } from "solid-js";
import type { Step } from "../../../src/project/step.ts";
import { Button } from "../parts/Button.tsx";
import { Hint } from "../parts/Hint.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { TextField } from "../parts/TextField.tsx";
import { ask } from "../state/bridge.ts";
import { apply } from "../state/edits.ts";
import { frames } from "../state/frames.ts";
import { createPlace } from "../state/places.ts";
import {
  clearSteps,
  describe,
  moveStep,
  recording,
  removeStep,
  setRecording,
  steps,
} from "../state/recorder.ts";

function StepText(props: { step: Step }) {
  const place = createPlace(() => props.step.at);

  return <>{describe(props.step, place())}</>;
}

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
    if (!target || saving()) return;

    setProblem(undefined);
    setSaving(true);
    const result = await apply("frame.add", {
      id: name().trim(),
      path: target.path,
      steps: JSON.stringify(steps),
      width: String(target.width),
      height: String(target.height),
    }).finally(() => setSaving(false));

    if (result.ok) {
      setName("");
      clearSteps();
    } else setProblem(result.reason);
  }

  return (
    <div data-flow>
      <div class="flex gap-2 border-b border-line px-3 pb-3">
        <select
          aria-label="Frame"
          class="select min-w-0 flex-1"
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
        <Button main={steps.length === 0} disabled={!frame()} onClick={() => void toggle()}>
          <Show
            when={recording() === undefined}
            fallback={<Square size={10} fill="currentColor" aria-hidden="true" />}
          >
            <Circle size={10} fill="currentColor" aria-hidden="true" class="text-red-500" />
          </Show>
          {recording() === undefined ? "Record" : "Stop"}
        </Button>
      </div>

      <Show
        when={steps.length > 0}
        fallback={<Hint>Press Record and use the page: each click, text and key is a step.</Hint>}
      >
        <ol class="border-b border-line py-1.5">
          <For each={steps}>
            {(step, index) => (
              <li data-step class="group flex items-start py-0.5 pr-1.5 pl-3 hover:bg-raised">
                <span class="min-w-0 flex-1 py-[5px] break-words">
                  <StepText step={step} />
                </span>
                <span class="flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                  <IconButton
                    icon={ArrowUp}
                    label="Move up"
                    disabled={index() === 0}
                    onClick={() => moveStep(index(), -1)}
                  />
                  <IconButton
                    icon={ArrowDown}
                    label="Move down"
                    disabled={index() === steps.length - 1}
                    onClick={() => moveStep(index(), 1)}
                  />
                  <IconButton icon={X} label="Remove" onClick={() => removeStep(index())} />
                </span>
              </li>
            )}
          </For>
        </ol>

        <form class="px-3 py-3" onSubmit={(event) => void save(event)}>
          <TextField
            name="id"
            aria-label="Frame name"
            placeholder="Frame name"
            value={name()}
            onInput={(event) => setName(event.currentTarget.value)}
          />
          <Button
            main
            type="submit"
            class="mt-2"
            aria-busy={saving()}
            disabled={recording() !== undefined || name().trim() === ""}
          >
            {saving() ? "Playing the steps twice…" : "Save as frame"}
          </Button>
          <Show when={problem()}>{(reason) => <p class="mt-2 text-removed">{reason()}</p>}</Show>
        </form>
      </Show>
    </div>
  );
}
