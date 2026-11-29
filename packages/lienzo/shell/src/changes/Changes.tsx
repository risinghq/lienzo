import { createResource, createSignal, For, Show } from "solid-js";
import type { ChangeData, CommitData, ProposeData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { apply, revision } from "../state/edits.ts";

async function read(): Promise<ChangeData[]> {
  const result = await run("change.list", {});

  return result.ok ? (result.data as ChangeData[]) : [];
}

function tone(line: string): string {
  if (line.startsWith("+++") || line.startsWith("---")) return "text-muted";
  if (line.startsWith("+")) return "bg-added/10 text-added";
  if (line.startsWith("-")) return "bg-removed/10 text-removed";
  if (line.startsWith("@@")) return "text-accent";

  return "";
}

// The diff without git's header lines, which name the file again.
function bodyOf(diff: string): string[] {
  const lines = diff.trimEnd().split("\n");
  const start = lines.findIndex((line) => line.startsWith("@@"));

  return start < 0 ? [] : lines.slice(start);
}

function File(props: { change: ChangeData }) {
  return (
    <section class="border-b border-line px-3 py-2" data-change={props.change.file}>
      <div class="font-mono break-all" style={{ "font-size": "11px" }}>
        {props.change.file}
      </div>
      <Show when={props.change.foreign}>{(why) => <p class="mt-1 text-removed">{why()}</p>}</Show>
      <pre class="mt-1 overflow-x-auto font-mono" style={{ "font-size": "11px" }}>
        <For each={bodyOf(props.change.diff)}>
          {(line) => <div class={tone(line)}>{line || " "}</div>}
        </For>
      </pre>
    </section>
  );
}

// The files lienzo changed since the last commit, and a commit of only them,
// kept here or proposed as a pull request.
export function Changes() {
  // Read again after each edit, like the inspector, so undo shows here too.
  const [changes] = createResource(revision, read);
  const [message, setMessage] = createSignal("");
  const [made, setMade] = createSignal<CommitData>();
  const [proposed, setProposed] = createSignal<ProposeData>();
  const list = () => changes.latest ?? [];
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
            Commit {commit().commit}: {commit().files.length} archivo(s).
          </p>
        )}
      </Show>
      <Show when={proposed()}>
        {(pull) => (
          <p class="border-b border-line px-3 py-2 text-muted">
            {pull().opened ? "Pull request abierto" : "Pull request actualizado"} desde{" "}
            <span class="font-mono">{pull().branch}</span>:{" "}
            <a class="text-accent underline" href={pull().pull} target="_blank" rel="noreferrer">
              {pull().pull}
            </a>
          </p>
        )}
      </Show>

      <Show
        when={list().length > 0}
        fallback={<p class="px-3 py-4 text-muted">No hay cambios desde el último commit.</p>}
      >
        <form class="border-b border-line px-3 py-2" onSubmit={(event) => void commit(event)}>
          <input
            name="message"
            aria-label="Mensaje del commit"
            placeholder="Mensaje del commit"
            class="w-full rounded border border-line bg-raised px-2 py-1.5 outline-none focus:border-accent"
            value={message()}
            onInput={(event) => setMessage(event.currentTarget.value)}
          />
          <div class="mt-2 flex gap-2">
            <button
              class="rounded border border-line px-2 py-1 hover:border-muted disabled:opacity-50"
              disabled={blocked()}
            >
              Crear commit
            </button>
            <button
              type="button"
              class="rounded border border-line px-2 py-1 hover:border-muted disabled:opacity-50"
              disabled={blocked()}
              onClick={() => void propose()}
            >
              Proponer cambios
            </button>
          </div>
        </form>

        <For each={list()}>{(change) => <File change={change} />}</For>
      </Show>
    </div>
  );
}
