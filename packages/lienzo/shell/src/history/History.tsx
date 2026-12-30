import { MotionList } from "@risinghq/ui/solid/feedback";
import { For, Match, refresh, Show, Switch } from "solid-js";
import type { StepChanges, StepData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { Button } from "../parts/Button.tsx";
import { clockOf } from "../parts/clock.ts";
import { Diff } from "../parts/Diff.tsx";
import { Hint } from "../parts/Hint.tsx";
import { Problem } from "../parts/Problem.tsx";
import { createAnswer } from "../state/answer.ts";
import { apply } from "../state/edits.ts";
import {
  backToNow,
  isRead,
  now,
  pictureOfStep,
  problem,
  readSteps,
  shown,
  showStep,
  steps,
} from "../state/steps.ts";

const DAY_MS = 24 * 60 * 60_000;

function dayOf(time: number): string {
  const day = new Date(time).toDateString();
  if (day === new Date().toDateString()) return "Today";
  if (day === new Date(Date.now() - DAY_MS).toDateString()) return "Yesterday";

  return new Date(time).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
}

const nameOf = (file: string) => file.slice(file.lastIndexOf("/") + 1);

function filesOf([first, ...others]: string[]): string {
  return others.length === 0 ? nameOf(first!) : `${nameOf(first!)} and ${others.length} more`;
}

async function returnTo(step: number) {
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

const UNANSWERED = { ok: false, reason: "The dev server did not answer." } as const;

function Details(props: { step: StepData; isNow: boolean; close: () => void }) {
  const told = createAnswer(() =>
    read("history.show", { step: String(props.step.id) }).catch(() => UNANSWERED),
  );
  const refusal = () => {
    const result = told();

    return result && !result.ok ? result.reason : undefined;
  };
  const changes = () => {
    const result = told();

    return result?.ok ? (result.data as StepChanges).changes : [];
  };

  return (
    <div class="pb-3" data-step-details>
      <Show when={!props.isNow}>
        <div class="flex gap-2 px-3 pt-1 pb-1">
          <Button main onClick={async () => (await returnTo(props.step.id)) && props.close()}>
            Return here
          </Button>
          <Button onClick={props.close}>Back to now</Button>
        </div>
      </Show>

      <Show when={refusal()}>
        {(why) => <Problem what="This step" why={why()} retry={() => refresh(told)} />}
      </Show>
      <For each={changes()}>{({ file, diff }) => <File file={file} diff={diff} />}</For>
    </div>
  );
}

function Thumbnail(props: { step: StepData }) {
  return (
    <span class="h-9 w-12 shrink-0 overflow-hidden rounded-sm border border-line bg-raised">
      <Show when={pictureOfStep(props.step)}>
        {(source) => (
          <img class="size-full object-cover object-top" src={source()} alt="" loading="lazy" />
        )}
      </Show>
    </span>
  );
}

function Step(props: { step: StepData }) {
  let row!: HTMLButtonElement;
  const isNow = () => props.step.id === now();
  const isShown = () => shown() === props.step.id;

  // The button that was pressed goes with the details.
  function close() {
    backToNow();
    row.focus();
  }

  return (
    <li class={{ "bg-raised": isShown() }} data-step={props.step.id}>
      <button
        ref={row}
        type="button"
        class="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-raised focus-visible:-outline-offset-2"
        aria-expanded={isShown() ? "true" : "false"}
        onClick={() => (isShown() ? backToNow() : showStep(props.step.id))}
      >
        <Thumbnail step={props.step} />

        <span class={["min-w-0 flex-1", { "text-muted": props.step.undone }]}>
          <span class="block truncate font-medium" title={props.step.title}>
            {props.step.title}
          </span>
          <span class="block truncate text-small text-muted" title={props.step.files.join("\n")}>
            {clockOf(props.step.time)}
            <Show when={props.step.by === "agent"}>
              {" · "}
              <span class="text-agent-ink">{props.step.agent ?? "Agent"}</span>
            </Show>
            {" · "}
            {filesOf(props.step.files)}
          </span>
        </span>

        <Show when={isNow() || props.step.undone}>
          <span class="shrink-0 text-small text-muted">{isNow() ? "Now" : "Undone"}</span>
        </Show>
      </button>

      <Show when={isShown()}>
        <Details step={props.step} isNow={isNow()} close={close} />
      </Show>
    </li>
  );
}

// The arrows walk the steps, and each one shows as it is reached. Escape leaves
// the one that shows.
function walk(event: KeyboardEvent & { currentTarget: HTMLElement }) {
  const by = { ArrowUp: -1, ArrowDown: 1, Escape: 0 }[event.key];
  const row = (event.target as Element).closest("[data-step]");
  if (by === undefined || !row || (by === 0 && shown() === undefined)) return;

  event.preventDefault();
  // The canvas would move the selected element.
  event.stopPropagation();

  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-step]")];
  const next = rows[rows.indexOf(row as HTMLElement) + by];
  if (!next) return;

  if (by === 0) backToNow();
  else showStep(Number(next.dataset.step));
  next.querySelector("button")!.focus();
}

export function History() {
  const isFirstOfDay = (at: number) =>
    at === 0 || dayOf(steps[at]!.time) !== dayOf(steps[at - 1]!.time);

  return (
    <div data-history onKeyDown={walk}>
      <Switch>
        <Match when={problem()}>
          {(why) => <Problem what="The history" why={why()} retry={() => void readSteps()} />}
        </Match>

        <Match when={steps.length > 0}>
          <MotionList as="ol">
            <For each={steps}>
              {(step, at) => (
                <>
                  <Show when={isFirstOfDay(at())}>
                    <li class="px-3 pt-2.5 pb-1 text-small text-muted">{dayOf(step.time)}</li>
                  </Show>
                  <Step step={step} />
                </>
              )}
            </For>
          </MotionList>

          <Show when={now() !== undefined}>
            <div class="px-3 pt-3">
              <Button onClick={() => void returnTo(0)}>Return to the start</Button>
            </div>
          </Show>
        </Match>

        <Match when={isRead()}>
          <Hint>No steps yet. Each edit made here, by you or by an agent, becomes one.</Hint>
        </Match>
      </Switch>
    </div>
  );
}
