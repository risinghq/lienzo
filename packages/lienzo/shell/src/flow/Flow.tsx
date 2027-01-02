import { MotionList, Shimmer } from "@risinghq/ui/solid/feedback";
import { ArrowDown, ArrowUp, Circle, Square, X } from "lucide";
import { Icon } from "../parts/Icon.tsx";
import { createSignal, flush, For, Show } from "solid-js";
import type { Step } from "../../../src/step.ts";
import { Button } from "../parts/Button.tsx";
import { Done } from "../parts/Done.tsx";
import { Hint } from "../parts/Hint.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { TextField } from "../parts/TextField.tsx";
import { ask } from "../state/frames/bridge.ts";
import { apply } from "../state/source/edits.ts";
import { frames, type Frame } from "../state/frames/frames.ts";
import { createPlace } from "../state/source/places.ts";
import {
  clearSteps,
  describe,
  moveStep,
  recording,
  removeStep,
  setRecording,
  steps,
} from "../state/frames/recorder.ts";
import { openFlow } from "../state/features/states.ts";

function StepText(props: { step: Step }) {
  const place = createPlace(() => props.step.at);

  return <>{describe(props.step, place())}</>;
}

export function Flow() {
  const [chosen, setChosen] = createSignal<string>();
  const [name, setName] = createSignal("");
  const [problem, setProblem] = createSignal<string>();
  const [saving, setSaving] = createSignal(false);
  const [saved, setSaved] = createSignal<{ id: string; frame: string }>();
  const frame = () => frames.find((one) => one.id === (recording() ?? chosen() ?? frames[0]?.id));

  async function record(target: Frame, on: boolean) {
    setProblem(undefined);
    setSaved(undefined);
    if (on) clearSteps();
    setRecording(on ? target.id : undefined);
    await ask(target.id, "record", { on });
  }

  // The button moves with its step, which takes the focus from it.
  function move(event: MouseEvent & { currentTarget: HTMLElement }, index: number, by: -1 | 1) {
    const button = event.currentTarget;
    moveStep(index, by);
    flush();
    button.focus();
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const target = frame();
    if (!target || saving()) return;

    const id = name().trim();
    setSaving(true);
    if (recording() !== undefined) await record(target, false);
    setProblem(undefined);

    const result = await apply("frame.add", {
      id,
      path: target.path,
      steps: JSON.stringify(steps),
      width: String(target.width),
      height: String(target.height),
    }).finally(() => setSaving(false));

    if (result.ok) {
      setName("");
      setSaved({ id, frame: target.id });
      clearSteps();
    } else setProblem(result.reason);
  }

  return (
    <Show
      when={frame()}
      fallback={<Hint>A flow is recorded in a frame. Add one from the bar at the bottom.</Hint>}
    >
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
        <Button
          main={steps.length === 0}
          onClick={() => void record(frame()!, recording() === undefined)}
        >
          <Show
            when={recording() === undefined}
            fallback={<Icon icon={Square} size={10} fill="currentColor" aria-hidden="true" />}
          >
            <Icon
              icon={Circle}
              size={10}
              fill="currentColor"
              aria-hidden="true"
              class="text-red-500"
            />
          </Show>
          {recording() === undefined ? "Record" : "Stop"}
        </Button>
      </div>

      <Show
        when={steps.length > 0}
        fallback={<Hint>Press Record and use the page: each click, text and key is a step.</Hint>}
      >
        <MotionList as="ol" class="border-b border-line py-1.5">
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
                    aria-disabled={index() === 0 ? "true" : undefined}
                    onClick={(event) => move(event, index(), -1)}
                  />
                  <IconButton
                    icon={ArrowDown}
                    label="Move down"
                    aria-disabled={index() === steps.length - 1 ? "true" : undefined}
                    onClick={(event) => move(event, index(), 1)}
                  />
                  <IconButton icon={X} label="Remove" onClick={() => removeStep(index())} />
                </span>
              </li>
            )}
          </For>
        </MotionList>

        <form class="px-3 py-3" onSubmit={(event) => void save(event)}>
          <TextField
            name="id"
            required
            pattern=".*\S.*"
            aria-label="Frame name"
            placeholder="Frame name"
            value={name()}
            onInput={(event) => setName(event.currentTarget.value)}
          />
          <div class="mt-2 flex items-center gap-2">
            <Button main type="submit" busy={saving() && "Saving"}>
              Save as frame
            </Button>
            <span role="status">
              <Show when={saving()}>
                <Shimmer>Playing the steps twice</Shimmer>
              </Show>
            </span>
          </div>
          <div role="alert">
            <Show when={problem()}>{(reason) => <p class="mt-2 text-removed">{reason()}</p>}</Show>
          </div>
        </form>
      </Show>

      <div role="status">
        <Show when={saved()}>
          {(flow) => (
            <>
              <Done>Saved as {flow().id}. Its frame plays the steps.</Done>
              <div class="px-3 py-3">
                <Button onClick={() => void openFlow(flow().id, flow().frame)}>
                  Open its frame
                </Button>
              </div>
            </>
          )}
        </Show>
      </div>
    </Show>
  );
}
