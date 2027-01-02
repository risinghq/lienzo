import { MotionList } from "@risinghq/ui/solid/feedback";
import { Bookmark } from "lucide";
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import type { StepData } from "../../../src/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { clockOf } from "../parts/clock.ts";
import { Hint } from "../parts/Hint.tsx";
import { Icon } from "../parts/Icon.tsx";
import { Problem } from "../parts/Problem.tsx";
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
} from "../state/features/steps.ts";
import { Details, returnTo } from "./Details.tsx";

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
          <span class="flex items-center gap-1 font-medium">
            <Show when={props.step.name}>
              <span class="shrink-0 text-accent-ink">
                <Icon icon={Bookmark} size={12} />
              </span>
            </Show>
            <span class="truncate" title={props.step.title}>
              {props.step.name ?? props.step.title}
            </span>
          </span>
          <span class="block truncate text-small text-muted" title={props.step.files.join("\n")}>
            {clockOf(props.step.time)}
            <Show when={props.step.by === "agent"}>
              {" · "}
              <span class="text-agent-ink">{props.step.agent ?? "Agent"}</span>
            </Show>
            {" · "}
            {props.step.name ? props.step.title : filesOf(props.step.files)}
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
  const isTyping = event.target instanceof HTMLInputElement && by !== 0;
  if (by === undefined || !row || isTyping || (by === 0 && shown() === undefined)) return;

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
  const [wantsNamed, setWantsNamed] = createSignal(false);
  const named = createMemo(() => steps.filter(({ name }) => name));
  // The last name can be taken out while only the named ones show.
  const isNamedOnly = () => wantsNamed() && named().length > 0;
  const listed = () => (isNamedOnly() ? named() : steps);
  const isFirstOfDay = (at: number) =>
    at === 0 || dayOf(listed()[at]!.time) !== dayOf(listed()[at - 1]!.time);

  return (
    <div data-history onKeyDown={walk}>
      <Switch>
        <Match when={problem()}>
          {(why) => <Problem what="The history" why={why()} retry={() => void readSteps()} />}
        </Match>

        <Match when={steps.length > 0}>
          <Show when={named().length > 0}>
            <label class="flex items-center gap-2 px-3 pt-2">
              <input
                type="checkbox"
                checked={isNamedOnly()}
                onChange={(event) => setWantsNamed(event.currentTarget.checked)}
              />
              Only named points
            </label>
          </Show>

          <MotionList as="ol">
            <For each={listed()}>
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
