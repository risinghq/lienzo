import { createResource, createSignal, For, Show } from "solid-js";
import type { ChangeData, CommitData, ProposeData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Button } from "../parts/Button.tsx";
import { Hint } from "../parts/Hint.tsx";
import { Problem } from "../parts/Problem.tsx";
import { TextField } from "../parts/TextField.tsx";
import { apply, revision } from "../state/edits.ts";
import { listed } from "../state/listed.ts";
import { inSession } from "../state/source.ts";

const read = () => listed<ChangeData>(run("change.list", {}));

function tone(line: string): string {
  if (line.startsWith("+++") || line.startsWith("---")) return "text-muted";
  if (line.startsWith("+")) return "bg-added/10 text-added";
  if (line.startsWith("-")) return "bg-removed/10 text-removed";
  if (line.startsWith("@@")) return "text-muted";

  return "";
}

function bodyOf(diff: string): string[] {
  const lines = diff.trimEnd().split("\n");
  const start = lines.findIndex((line) => line.startsWith("@@"));

  return start < 0 ? [] : lines.slice(start);
}

function File(props: { change: ChangeData }) {
  return (
    <section class="border-b border-line py-2.5" data-change={props.change.file}>
      <div class="px-3 font-mono text-small font-medium break-all">{props.change.file}</div>
      <Show when={props.change.foreign}>
        {(why) => <p class="mt-1 px-3 text-removed">{why()}</p>}
      </Show>
      <pre class="mt-1.5 font-mono text-small wrap-break-word whitespace-pre-wrap">
        <For each={bodyOf(props.change.diff)}>
          {(line) => <div class={`px-3 ${tone(line)}`}>{line || " "}</div>}
        </For>
      </pre>
    </section>
  );
}

export function Changes() {
  const [changes, { refetch }] = createResource(revision, read);
  const [message, setMessage] = createSignal("");
  const [made, setMade] = createSignal<CommitData>();
  const [proposed, setProposed] = createSignal<ProposeData>();
  const list = () => changes.latest?.items ?? [];
  const blocked = () => message().trim() === "" || list().some((change) => change.foreign !== null);

  async function commit(event: SubmitEvent) {
    event.preventDefault();
    const result = await apply("change.commit", { message: message() });
    if (!result.ok) return;

    setProposed(undefined);
    setMade(result.data as CommitData);
    setMessage("");
  }

  async function propose() {
    const result = await apply("change.propose", { message: message() });
    if (!result.ok) return;

    setMade(undefined);
    setProposed(result.data as ProposeData);
    setMessage("");
  }

  return (
    <div data-changes>
      <Show when={made()}>
        {(commit) => (
          <p class="border-b border-line px-3 py-2 text-muted">
            Commit {commit().commit}: {commit().files.length} file(s).
          </p>
        )}
      </Show>
      <Show when={proposed()}>
        {(pull) => (
          <p class="border-b border-line px-3 py-2 text-muted">
            {pull().opened ? "Pull request opened" : "Pull request updated"} from{" "}
            <span class="font-mono">{pull().branch}</span>:{" "}
            <a
              class="break-all text-accent-ink underline"
              href={pull().pull}
              target="_blank"
              rel="noreferrer"
            >
              {pull().pull}
            </a>
          </p>
        )}
      </Show>

      <Show
        when={list().length > 0}
        fallback={
          <Show
            when={changes.latest?.problem}
            fallback={
              <Show when={changes.latest}>
                <Hint>lienzo and its agents changed nothing since the last commit.</Hint>
              </Show>
            }
          >
            {(why) => <Problem what="The changes" why={why()} retry={() => void refetch()} />}
          </Show>
        }
      >
        {/* The host of a session proposes them, under the person's account. */}
        <Show
          when={!inSession}
          fallback={
            <p class="border-b border-line px-3 pb-3 text-muted">
              Propose, at the top right, opens a pull request with these.
            </p>
          }
        >
          <form class="border-b border-line px-3 pb-3" onSubmit={(event) => void commit(event)}>
            <TextField
              name="message"
              aria-label="Commit message"
              placeholder="Commit message"
              value={message()}
              onInput={(event) => setMessage(event.currentTarget.value)}
            />
            <div class="mt-2 flex gap-2">
              <Button main type="submit" disabled={blocked()}>
                Create commit
              </Button>
              <Button disabled={blocked()} onClick={() => void propose()}>
                Propose changes
              </Button>
            </div>
          </form>
        </Show>

        <For each={list()}>{(change) => <File change={change} />}</For>
      </Show>
    </div>
  );
}
