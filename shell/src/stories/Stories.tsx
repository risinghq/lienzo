import { createResource, For, Match, Show, Switch } from "solid-js";
import type { ArgData, StoryData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { apply, revision } from "../state/edits.ts";
import { frames } from "../state/frames.ts";
import { storyAt } from "../state/stories.ts";

async function readArgs(story: StoryData): Promise<ArgData[]> {
  const result = await run("args.get", { file: story.file, export: story.export });

  return result.ok ? (result.data as ArgData[]) : [];
}

function Arg(props: { story: StoryData; arg: ArgData }) {
  // args.set takes JSON: a string arg is sent quoted, a number as typed.
  const set = (value: string) =>
    apply("args.set", {
      file: props.story.file,
      export: props.story.export,
      arg: props.arg.name,
      value,
    });
  const label = `${props.arg.name} en ${props.story.file}`;

  return (
    <Switch>
      <Match when={props.arg.value === null}>
        <div class="flex items-center gap-2 py-1" title={label}>
          <span class="min-w-0 flex-1 truncate font-mono" style={{ "font-size": "11px" }}>
            {props.arg.name}
          </span>
          <span class="text-muted">calculado</span>
        </div>
      </Match>

      <Match when={typeof props.arg.value === "boolean"}>
        <label class="flex items-center gap-2 py-1" title={label}>
          <span class="min-w-0 flex-1 truncate font-mono" style={{ "font-size": "11px" }}>
            {props.arg.name}
          </span>
          <input
            type="checkbox"
            name={props.arg.name}
            checked={props.arg.value === true}
            onChange={(event) => set(String(event.currentTarget.checked))}
          />
        </label>
      </Match>

      <Match when={true}>
        <ValueRow
          name={props.arg.name}
          label={props.arg.name}
          value={String(props.arg.value)}
          title={label}
          set={(draft) => set(typeof props.arg.value === "string" ? JSON.stringify(draft) : draft)}
        />
      </Match>
    </Switch>
  );
}

function Story(props: { story: StoryData }) {
  // Read again after each edit, like the inspector, so undo shows here too.
  const [args] = createResource(
    () => [props.story, revision()] as const,
    ([story]) => readArgs(story),
  );

  return (
    <Field label={`${props.story.title} / ${props.story.name}`}>
      <Show
        when={(args.latest ?? []).length > 0}
        fallback={
          <Show when={!args.loading}>
            <p class="text-muted">Esta historia no declara args literales.</p>
          </Show>
        }
      >
        <For each={args.latest}>{(arg) => <Arg story={props.story} arg={arg} />}</For>
      </Show>
    </Field>
  );
}

// The args of each story a frame draws. A change rewrites the story's own
// args object in its stories file.
export function Stories() {
  const shown = () => [...new Set(frames.flatMap((frame) => storyAt(frame.path) ?? []))];

  return (
    <div data-stories>
      <Show
        when={shown().length > 0}
        fallback={<p class="px-3 py-4 text-muted">Ningún marco muestra una historia.</p>}
      >
        <For each={shown()}>{(story) => <Story story={story} />}</For>
      </Show>
    </div>
  );
}
