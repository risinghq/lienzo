import { For, refresh, Show } from "solid-js";
import type { FileChanges, SinceChanges, StepChanges, StepData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { Button } from "../parts/Button.tsx";
import { Diff } from "../parts/Diff.tsx";
import { Hint } from "../parts/Hint.tsx";
import { Problem } from "../parts/Problem.tsx";
import { TextField } from "../parts/TextField.tsx";
import { createAnswer } from "../state/lib/answer.ts";
import { apply, send } from "../state/source/edits.ts";
import { compare, isComparing } from "../state/features/steps.ts";
import styles from "./Details.module.css";

const UNANSWERED = { ok: false, reason: "The dev server did not answer." } as const;

export async function returnTo(step: number) {
  const result = await apply("history.return", { step: String(step) });

  return result.ok;
}

function File(props: { file: string; diff: string | null }) {
  return (
    <section class="pt-2">
      <h3 class="px-3 pb-1 font-mono text-small font-medium break-all">{props.file}</h3>
      <Show
        when={props.diff}
        fallback={<p class="px-3 text-muted">It is not text, or too much changed to compare.</p>}
      >
        {(diff) => <Diff diff={diff()} />}
      </Show>
    </section>
  );
}

// What the step did, or what changed since it.
function Changes(props: { step: number; isSince: boolean }) {
  const told = createAnswer(() =>
    read(props.isSince ? "history.compare" : "history.show", { step: String(props.step) }).catch(
      () => UNANSWERED,
    ),
  );
  const refusal = () => {
    const result = told();

    return result && !result.ok ? result.reason : undefined;
  };
  const changes = (): FileChanges | undefined => {
    const result = told();

    return result?.ok ? (result.data as StepChanges | SinceChanges).changes : undefined;
  };

  return (
    <>
      <Show when={refusal()}>
        {(why) => <Problem what="This step" why={why()} retry={() => refresh(told)} />}
      </Show>
      <Show when={changes()?.length === 0}>
        <Hint>The files are the same as they were then.</Hint>
      </Show>
      <For each={changes() ?? []}>{({ file, diff }) => <File file={file} diff={diff} />}</For>
    </>
  );
}

function Mode(props: { of: boolean; children: string }) {
  return (
    <button
      type="button"
      class={styles.mode}
      aria-pressed={isComparing() === props.of ? "true" : "false"}
      onClick={() => compare(props.of)}
    >
      {props.children}
    </button>
  );
}

function Name(props: { step: StepData }) {
  return (
    <TextField
      name="point"
      aria-label="Name of this point"
      placeholder="Name this point"
      maxlength={80}
      value={props.step.name ?? ""}
      onChange={(event) =>
        void send("history.name", {
          step: String(props.step.id),
          name: event.currentTarget.value,
        })
      }
    />
  );
}

export function Details(props: { step: StepData; isNow: boolean; close: () => void }) {
  return (
    <div class="pb-3" data-step-details>
      <div class="flex flex-col gap-2 px-3 pt-1 pb-1">
        <Name step={props.step} />
        <Show when={!props.isNow}>
          <div role="group" aria-label="What to show" class={styles.modes}>
            <Mode of={false}>This step</Mode>
            <Mode of={true}>Since then</Mode>
          </div>
          <div class="flex gap-2">
            <Button main onClick={async () => (await returnTo(props.step.id)) && props.close()}>
              Return here
            </Button>
            <Button onClick={props.close}>Back to now</Button>
          </div>
          <Show when={!props.step.picture}>
            <p class="text-muted">
              No picture was drawn after this step, so the canvas shows the page as it is now.
            </p>
          </Show>
        </Show>
      </div>

      <Changes step={props.step.id} isSince={isComparing() && !props.isNow} />
    </div>
  );
}
