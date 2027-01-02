import type { JSX } from "@solidjs/web";
import { createSignal, For, Match, refresh, Show, Switch } from "solid-js";
import type { ChangeData, CommitData, ProposeData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Button } from "../parts/Button.tsx";
import { countOf } from "../parts/count.ts";
import { Diff } from "../parts/Diff.tsx";
import { Done } from "../parts/Done.tsx";
import { Hint } from "../parts/Hint.tsx";
import { Problem } from "../parts/Problem.tsx";
import { TextField } from "../parts/TextField.tsx";
import { createAnswer } from "../state/lib/answer.ts";
import { apply, revision } from "../state/source/edits.ts";
import { listed } from "../state/lib/listed.ts";
import { inSession } from "../state/link/source.ts";

function File(props: { change: ChangeData }) {
  return (
    <section class="border-b border-line py-2.5" data-change={props.change.file}>
      <div class="px-3 font-mono text-small font-medium break-all">{props.change.file}</div>
      <Show when={props.change.foreign}>
        {(why) => <p class="mt-1 px-3 text-removed">{why()}</p>}
      </Show>
      <div class="mt-1.5">
        <Diff diff={props.change.diff} />
      </div>
    </section>
  );
}

// The two ways the changes leave lienzo.
type Way = "commit" | "propose";
type Outcome = ({ way: "commit" } & CommitData) | ({ way: "propose" } & ProposeData);

function Told(props: { outcome: Outcome }) {
  const pull = () => (props.outcome.way === "propose" ? props.outcome : undefined);
  const made = () => (props.outcome.way === "commit" ? props.outcome : undefined);

  return (
    <Done>
      <Show when={made()}>
        {(commit) => (
          <span>
            Commit {commit().commit}: {countOf(commit().files)}.
          </span>
        )}
      </Show>
      <Show when={pull()}>
        {(pull) => (
          <span>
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
          </span>
        )}
      </Show>
    </Done>
  );
}

// What a person can do with the changes from here, or else where to do it.
function Ways(props: { hasForeign: boolean; children: JSX.Element }) {
  return (
    <Switch fallback={props.children}>
      {/* The host of a session proposes them, under the person's account. */}
      <Match when={inSession}>
        <p class="border-b border-line px-3 pb-3 text-muted">
          Propose, at the top right, opens a pull request with these.
        </p>
      </Match>
      <Match when={props.hasForeign}>
        <p class="border-b border-line px-3 pb-3 text-muted">
          A file below also holds changes made outside lienzo. Commit these with git, so that you
          choose what goes in.
        </p>
      </Match>
    </Switch>
  );
}

export function Changes() {
  const changes = createAnswer(() => {
    revision();

    return listed<ChangeData>(run("change.list", {}));
  });
  const [message, setMessage] = createSignal("");
  const [doing, setDoing] = createSignal<Way>();
  const [outcome, setOutcome] = createSignal<Outcome>();
  const list = () => changes()?.items ?? [];
  const hasForeign = () => list().some((change) => change.foreign !== null);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (doing()) return;

    const way = (event.submitter as HTMLButtonElement).value as Way;
    setDoing(way);
    const result = await apply(`change.${way}`, { message: message() }).finally(() =>
      setDoing(undefined),
    );
    if (!result.ok) return;

    setOutcome({ way, ...(result.data as object) } as Outcome);
    setMessage("");
  }

  return (
    <div data-changes>
      <Show when={list().length > 0}>
        <Ways hasForeign={hasForeign()}>
          <form class="border-b border-line px-3 pb-3" onSubmit={(event) => void submit(event)}>
            <TextField
              name="message"
              aria-label="Commit message"
              placeholder="Commit message"
              required
              pattern=".*\S.*"
              value={message()}
              onInput={(event) => setMessage(event.currentTarget.value)}
            />
            <div class="mt-2 flex gap-2">
              <Button main type="submit" value="commit" busy={doing() === "commit" && "Committing"}>
                Create commit
              </Button>
              <Button type="submit" value="propose" busy={doing() === "propose" && "Proposing"}>
                Propose changes
              </Button>
            </div>
          </form>
        </Ways>
      </Show>

      <div role="status">
        <Show when={outcome()}>{(told) => <Told outcome={told()} />}</Show>
      </div>

      <Show when={changes()?.problem}>
        {(why) => <Problem what="The changes" why={why()} retry={() => refresh(changes)} />}
      </Show>
      <Show when={changes() && !changes()?.problem && list().length === 0 && !outcome()}>
        <Hint>lienzo and its agents changed nothing since the last commit.</Hint>
      </Show>
      <For each={list()}>{(change) => <File change={change} />}</For>
    </div>
  );
}
