import { Plus, SquareArrowDown as Inner, Trash } from "lucide";
import { createMemo, For, Show } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { Letter } from "../parts/Glyphs.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { ValueField } from "../parts/ValueField.tsx";
import { tokens } from "../state/source/tokens.ts";
import { setStyle, setStyles, tryStyle } from "../state/source/writing.ts";
import { fitting } from "../tokens/fits.ts";
import { clearStyles } from "./clear.ts";
import type { Look } from "./look.ts";
import { scales } from "./scales.ts";
import { printShadows, shadowsOf, type Shadow } from "./shadows.ts";
import { Steps } from "./Steps.tsx";
import { Value } from "./Value.tsx";

const SOFT: Shadow = {
  inset: false,
  x: "0px",
  y: "4px",
  blur: "12px",
  spread: "0px",
  color: "rgb(0 0 0 / 15%)",
};

type Part = Exclude<keyof Shadow, "inset">;

// Each part with a property that takes the same values, which checks what is
// typed: a blur is never negative.
const LENGTHS: { part: Part; letter: string; title: string; like: string }[] = [
  { part: "x", letter: "X", title: "To the right", like: "left" },
  { part: "y", letter: "Y", title: "Down", like: "top" },
  { part: "blur", letter: "B", title: "Blur", like: "padding-top" },
  { part: "spread", letter: "S", title: "Spread", like: "left" },
];

function Layer(props: {
  number: number;
  shadow: Shadow;
  change: (changed: Partial<Shadow>) => string;
  remove: () => void;
}) {
  // An emptied length is none, and an emptied colour the text's.
  const written = (part: Part, value: string) =>
    props.change({ [part]: value || (part === "color" ? "currentcolor" : "0px") });

  const edits = (part: Part) => ({
    name: `shadow-${props.number}-${part}`,
    label: `Shadow ${props.number} ${part}`,
    value: props.shadow[part],
    set: (value: string) => setStyle("box-shadow", written(part, value)),
    attempt() {
      const trial = tryStyle("box-shadow");
      if (!trial) return undefined;

      return {
        show: (value: string) => trial.show(written(part, value)),
        keep: (value: string) => trial.keep(written(part, value)),
        drop: trial.drop,
      };
    },
  });

  return (
    <div role="group" aria-label={`Shadow ${props.number}`} class="grid grid-cols-2 gap-1.5">
      <div class="col-span-2 flex items-center gap-0.5">
        <ValueField
          {...edits("color")}
          property="color"
          title="Colour"
          colorTokens={fitting(tokens(), "color")}
        />
        <IconButton
          icon={Inner}
          label="Inside the element"
          aria-pressed={props.shadow.inset ? "true" : "false"}
          onClick={() => void setStyle("box-shadow", props.change({ inset: !props.shadow.inset }))}
        />
        <IconButton icon={Trash} label={`Remove shadow ${props.number}`} onClick={props.remove} />
      </div>

      {LENGTHS.map(({ part, letter, title, like }) => (
        <ValueField
          {...edits(part)}
          property={like}
          title={title}
          sign={<Letter>{letter}</Letter>}
        />
      ))}
    </div>
  );
}

export function Shadows(props: { look: Look; hasSteps: boolean }) {
  const layers = createMemo(() => shadowsOf(props.look("box-shadow")));
  const isEmpty = () => layers()?.length === 0 && !props.look.isMixed("box-shadow");

  const write = (shadows: Shadow[]) => setStyles({ "box-shadow": printShadows(shadows) });
  const remove = (index: number) => {
    const left = layers()!.filter((_, at) => at !== index);

    void (left.length > 0 ? write(left) : clearStyles(["box-shadow"], { "box-shadow": "none" }));
  };
  const changed = (index: number, change: Partial<Shadow>) =>
    printShadows(layers()!.map((layer, at) => (at === index ? { ...layer, ...change } : layer)));

  return (
    <Field
      label="Shadow"
      isEmpty={isEmpty() && !props.hasSteps}
      aside={
        <Show when={layers() && !props.look.isMixed("box-shadow")}>
          <IconButton
            icon={Plus}
            label="Add shadow"
            onClick={() => void write([...layers()!, SOFT])}
          />
        </Show>
      }
    >
      <Show
        when={layers() && !props.look.isMixed("box-shadow")}
        fallback={<Value of="box-shadow" look={props.look} />}
      >
        <div class="grid gap-3">
          <For keyed={false} each={layers()}>
            {(shadow, index) => (
              <Layer
                number={index + 1}
                shadow={shadow()}
                change={(change) => changed(index, change)}
                remove={() => remove(index)}
              />
            )}
          </For>
        </div>
      </Show>

      <Show when={props.hasSteps}>
        <Steps scale={scales.shadow} />
      </Show>
    </Field>
  );
}
