import {
  AppWindow,
  Copy,
  CornerDownRight,
  Download,
  Laptop,
  Layers,
  LayoutGrid,
  Monitor,
  Scan,
  Smartphone,
  Tablet,
  Trash,
} from "lucide";
import { createMemo, For, Show } from "solid-js";
import { DATA_KINDS } from "../../../src/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { Choices } from "../parts/Choices.tsx";
import { Field } from "../parts/Field.tsx";
import { Letter } from "../parts/Glyphs.tsx";
import { Icon } from "../parts/Icon.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { Pick } from "../parts/Pick.tsx";
import { ValueField } from "../parts/ValueField.tsx";
import { ACTIONS, isReady, keysOf } from "../state/actions.ts";
import { frames, setThemes, trySides, writeSide, type Side } from "../state/frames/frames.ts";
import { SCREENS } from "../state/lib/screens.ts";
import { selectedFrames } from "../state/frames/selection.ts";
import { source } from "../state/link/source.ts";
import { setData } from "../state/features/states.ts";
import { themeChoices } from "../state/source/tokens.ts";

const ICONS = { Phone: Smartphone, Tablet, Laptop, Desktop: Monitor };

const SCREEN_CHOICES = SCREENS.map(({ name, width }) => ({
  value: `${width}px`,
  label: `${name}, ${width} px wide`,
  icon: ICONS[name],
}));

const SYSTEM = "system theme";

// Each side with a CSS property that takes the same lengths, which checks what
// is typed: a place may be negative and a size may not.
const SIDES: { side: Side; letter: string; label: string; like: string }[] = [
  { side: "width", letter: "W", label: "Frame width", like: "width" },
  { side: "height", letter: "H", label: "Frame height", like: "height" },
  { side: "x", letter: "X", label: "Frame from the left", like: "left" },
  { side: "y", letter: "Y", label: "Frame from the top", like: "top" },
];

const chosen = () => frames.filter(({ id }) => selectedFrames().includes(id));

// What all the selected frames have, or nothing when they differ.
function shared<Value>(read: (frame: (typeof frames)[number]) => Value): Value | undefined {
  const values = new Set(chosen().map(read));

  return values.size === 1 ? [...values][0] : undefined;
}

function Heading() {
  const title = () => {
    const [first, ...others] = chosen();

    return others.length > 0 ? `${others.length + 1} frames` : first?.path;
  };

  return (
    <section class="flex items-center gap-1.5 border-b border-line py-2 pr-2 pl-3">
      <Icon icon={AppWindow} size={15} class="shrink-0 text-accent-ink" />
      <h2 class="min-w-0 flex-1 truncate font-medium" title={title()}>
        {title()}
      </h2>

      <div class="flex">
        <IconButton
          icon={CornerDownRight}
          label="Select the page"
          keys={keysOf("page")}
          onClick={() => void ACTIONS.page.run()}
        />
        <IconButton
          icon={Scan}
          label="Zoom to the selection"
          keys={keysOf("fitSelection")}
          onClick={() => ACTIONS.fitSelection.run()}
        />
        <IconButton
          icon={Copy}
          label="Duplicate"
          keys={keysOf("duplicate")}
          onClick={() => void ACTIONS.duplicate.run()}
        />
        <IconButton
          icon={Trash}
          label="Delete"
          keys={keysOf("remove")}
          onClick={() => void ACTIONS.remove.run()}
        />
      </div>
    </section>
  );
}

function Length(props: (typeof SIDES)[number]) {
  const length = () => shared((frame) => frame[props.side]);

  return (
    <ValueField
      name={`frame-${props.side}`}
      label={props.label}
      title={props.label}
      property={props.like}
      value={length() === undefined ? "" : `${length()}px`}
      placeholder={length() === undefined ? "Mixed" : undefined}
      sign={<Letter>{props.letter}</Letter>}
      set={(value) => writeSide(selectedFrames(), props.side, value)}
      attempt={() => trySides(selectedFrames(), props.side)}
    />
  );
}

function Size() {
  const width = () => shared((frame) => `${frame.width}px`) ?? "";
  // A place is of one frame: several keep theirs to each other.
  const sides = () => (chosen().length > 1 ? SIDES.slice(0, 2) : SIDES);

  return (
    <Field label="Size">
      <div class="grid gap-1.5">
        <Choices
          label="Screen"
          choices={SCREEN_CHOICES}
          value={width()}
          set={(value) => void writeSide(selectedFrames(), "width", value)}
        />
        <div class="grid grid-cols-2 gap-1.5">
          <For each={sides()}>{(side) => <Length {...side} />}</For>
        </div>
      </div>
    </Field>
  );
}

function Theme() {
  const theme = () => shared((frame) => frame.theme ?? SYSTEM);

  return (
    <Field label="Theme">
      <Pick
        name="frame-theme"
        label="Theme"
        choices={[SYSTEM, ...themeChoices()]}
        value={theme() ?? ""}
        isMixed={theme() === undefined}
        set={(name) => setThemes(selectedFrames(), name === SYSTEM ? undefined : name)}
      />
    </Field>
  );
}

const AS_IT_IS = "as it is";

// Which state the page's data is held in.
function Data() {
  const state = () => shared((frame) => frame.data?.as ?? AS_IT_IS);

  return (
    <Field label="Data">
      <Pick
        name="frame-data"
        label="Data"
        choices={[AS_IT_IS, ...DATA_KINDS]}
        value={state() ?? ""}
        isMixed={state() === undefined}
        set={(name) =>
          void setData(
            selectedFrames(),
            DATA_KINDS.find((kind) => kind === name),
          )
        }
      />
    </Field>
  );
}

// What the selected frames show, and what can change in them.
export function FrameCard() {
  const several = createMemo(() => chosen().length > 1);
  const hasActions = () => several() || isReady(ACTIONS.saveFrame);

  return (
    <div data-frame-card>
      <Heading />
      <Size />
      <Theme />
      <Show when={source === "live"}>
        <Data />
      </Show>

      <Show when={hasActions()}>
        <div class="grid gap-1.5 p-3">
          <Show when={isReady(ACTIONS.states)}>
            <Button class="w-full" onClick={() => void ACTIONS.states.run()}>
              <Icon icon={Layers} size={14} />
              Open every state
            </Button>
          </Show>
          <Show
            when={several()}
            fallback={
              <Button class="w-full" onClick={() => void ACTIONS.saveFrame.run()}>
                <Icon icon={Download} size={14} />
                Save as PNG
              </Button>
            }
          >
            <Button class="w-full" onClick={() => ACTIONS.tidy.run()}>
              <Icon icon={LayoutGrid} size={14} />
              Tidy into rows
            </Button>
          </Show>
        </div>
      </Show>
    </div>
  );
}
