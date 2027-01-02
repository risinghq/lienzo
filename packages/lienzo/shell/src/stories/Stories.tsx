import { For, refresh, Show } from "solid-js";
import type { ArgData, StoryData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { Hint } from "../parts/Hint.tsx";
import { LiteralRow } from "../parts/LiteralRow.tsx";
import { Problem } from "../parts/Problem.tsx";
import { createAnswer } from "../state/lib/answer.ts";
import { answered, apply, revision } from "../state/source/edits.ts";
import { frames } from "../state/frames/frames.ts";
import { listed, type Listed } from "../state/lib/listed.ts";
import { storyAt } from "../state/frames/stories.ts";
import { setWantedValue, shownValue } from "../state/source/wanted.ts";

// `began` is how many edits were answered when they were read.
type Args = Listed<ArgData> & { began: number };

async function readArgs(story: StoryData): Promise<Args> {
  const began = answered();
  const args = run("args.get", { file: story.file, export: story.export });

  return { began, ...(await listed<ArgData>(args)) };
}

function Arg(props: { story: StoryData; arg: ArgData; began: number }) {
  const key = () => `arg ${props.story.file} ${props.story.export} ${props.arg.name}`;
  const set = (value: string) =>
    setWantedValue(key(), value, () =>
      apply("args.set", {
        file: props.story.file,
        export: props.story.export,
        arg: props.arg.name,
        value,
      }),
    );
  const kind = () =>
    props.arg.value === null ? null : (typeof props.arg.value as "string" | "number" | "boolean");

  return (
    <LiteralRow
      name={props.arg.name}
      title={`${props.arg.name} in ${props.story.file}`}
      kind={kind()}
      value={shownValue(key(), props.arg.value, props.began)}
      computed={props.arg.value === null}
      set={(value) => value !== undefined && void set(value)}
    />
  );
}

function Story(props: { story: StoryData }) {
  const args = createAnswer(() => {
    revision();

    return readArgs(props.story);
  });
  const list = () => args()?.items ?? [];

  return (
    <Field label={`${props.story.title} / ${props.story.name}`}>
      <Show
        when={list().length > 0}
        fallback={
          <Show
            when={args()?.problem}
            fallback={
              <Show when={args()}>
                <p class="text-muted">This story declares no literal args.</p>
              </Show>
            }
          >
            {(why) => <Problem what="The args" why={why()} retry={() => refresh(args)} />}
          </Show>
        }
      >
        <For keyed={false} each={list()}>
          {(arg) => <Arg story={props.story} arg={arg()} began={args()!.began} />}
        </For>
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
