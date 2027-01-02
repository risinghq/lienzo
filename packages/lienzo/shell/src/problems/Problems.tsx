import { createSignal, For, Show } from "solid-js";
import type { Problem } from "../../../src/protocol.ts";
import { clearProblems, reportProblems } from "../api.ts";
import { Button } from "../parts/Button.tsx";
import { clockOf } from "../parts/clock.ts";
import { Copy } from "../parts/Copy.tsx";
import { Done } from "../parts/Done.tsx";
import { Hint } from "../parts/Hint.tsx";
import { TextArea } from "../parts/TextField.tsx";
import { setNotice } from "../state/link/notice.ts";
import { problems } from "../state/link/problems.ts";
import { isHosted } from "../state/link/source.ts";
import { Design } from "./Design.tsx";

const PLACES: Record<Problem["from"], string> = {
  server: "Dev server",
  page: "Page",
  canvas: "lienzo",
};

const placeOf = ({ from, where }: Problem) => where ?? PLACES[from];

function textOf(problem: Problem): string {
  return `${placeOf(problem)}:\n${problem.text}`;
}

const copyFailed = () => setNotice("The browser did not let lienzo copy it.");

function Entry(props: { problem: Problem }) {
  const lines = () => props.problem.text.split("\n");
  const rest = () =>
    lines()
      .slice(1)
      .map((line) => line.trimStart())
      .join("\n");

  return (
    <li class="border-b border-line px-3 py-2.5">
      <p class="font-medium wrap-anywhere select-text">{lines()[0]}</p>

      <Show when={rest()}>
        <pre class="mt-1 max-h-40 overflow-auto font-mono text-small whitespace-pre text-muted select-text">
          {rest()}
        </pre>
      </Show>

      <p class="mt-1 flex items-center gap-2 text-small text-muted">
        <span class="min-w-0 flex-1 truncate">
          {placeOf(props.problem)} · {clockOf(props.problem.last)}
          <Show when={props.problem.count > 1}> · {props.problem.count} times</Show>
        </span>
        <Copy
          class="shrink-0 hover:text-ink"
          text={textOf(props.problem)}
          label="Copy"
          failed={copyFailed}
        />
      </p>
    </li>
  );
}

// On a developer's own machine nothing leaves it, so only a hosted session can
// send what went wrong.
function Report() {
  const [state, setState] = createSignal<"rest" | "sending" | "sent" | "failed">("rest");
  let field!: HTMLTextAreaElement;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const words = field.value.trim();
    if (!words) return field.focus();

    setState("sending");
    const isSent = await reportProblems(words);
    setState(isSent ? "sent" : "failed");
  }

  return (
    <Show when={state() !== "sent"} fallback={<Done>Sent. Thank you.</Done>}>
      <form class="grid gap-2 px-3 py-3" onSubmit={(event) => void submit(event)}>
        <label class="font-medium" for="report-words">
          Something else wrong?
        </label>
        <TextArea
          id="report-words"
          ref={field}
          rows={3}
          maxlength={2000}
          placeholder="What you did, and what happened"
        />
        <p class="text-small text-muted">
          Sends your words and the problems listed here to the people who make lienzo.
        </p>
        <Show when={state() === "failed"}>
          <p role="alert" class="text-small text-removed">
            It was not sent. Try again.
          </p>
        </Show>
        <Button type="submit" busy={state() === "sending" && "Sending"} class="justify-self-start">
          Send
        </Button>
      </form>
    </Show>
  );
}

export function Problems() {
  return (
    <>
      <Design />

      <h2 class="px-3 pt-4 pb-1.5 text-muted">Errors</h2>
      <Show
        when={problems().length > 0}
        fallback={<Hint>Nothing has gone wrong in this project's pages or its server.</Hint>}
      >
        <ul>
          <For each={problems()} keyed={(problem) => problem.id}>
            {(problem) => <Entry problem={problem()} />}
          </For>
        </ul>
        <div class="px-3 py-2.5">
          <Button onClick={() => void clearProblems()}>Clear the list</Button>
        </div>
      </Show>

      <Show when={isHosted}>
        <Report />
      </Show>
    </>
  );
}
