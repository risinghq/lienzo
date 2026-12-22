import { createResource, For, Show } from "solid-js";
import type { ArgData, StoryData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { Hint } from "../parts/Hint.tsx";
import { LiteralRow } from "../parts/LiteralRow.tsx";
import { apply, revision } from "../state/edits.ts";
import { frames } from "../state/frames.ts";
import { storyAt } from "../state/stories.ts";

async function readArgs(story: StoryData): Promise<ArgData[]> {
  const result = await run("args.get", { file: story.file, export: story.export });

  return result.ok ? (result.data as ArgData[]) : [];
}

function Arg(props: { story: StoryData; arg: ArgData }) {
  const set = (value: string) =>
    apply("args.set", {
      file: props.story.file,
      export: props.story.export,
      arg: props.arg.name,
      value,
    });
  const kind = () =>
    props.arg.value === null ? null : (typeof props.arg.value as "string" | "number" | "boolean");

  return (
    <LiteralRow
      name={props.arg.name}
      title={`${props.arg.name} in ${props.story.file}`}
      kind={kind()}
      value={props.arg.value}
      computed={props.arg.value === null}
      set={(value) => value !== undefined && void set(value)}
    />
  );
}

function Story(props: { story: StoryData }) {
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
            <p class="text-muted">This story declares no literal args.</p>
          </Show>
        }
      >
        <For each={args.latest}>{(arg) => <Arg story={props.story} arg={arg} />}</For>
      </Show>
    </Field>
  );
}

export function Stories() {
  const shown = () => [...new Set(frames.flatMap((frame) => storyAt(frame.path) ?? []))];

  return (
    <div data-stories>
      <Show when={shown().length > 0} fallback={<Hint>No frame shows a story.</Hint>}>
        <For each={shown()}>{(story) => <Story story={story} />}</For>
      </Show>
    </div>
  );
}
