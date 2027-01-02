import { Blend, Link2 as Evenly, PaintBucket as Fill, SquareRoundCorner as Radius } from "lucide";
import { Icon } from "../parts/Icon.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Field } from "../parts/Field.tsx";
import { alike, areSidesApart, setSidesApart } from "../state/source/alike.ts";
import { sharedClasses } from "../state/source/classes.ts";
import { info } from "../state/link/project.ts";
import { narrowReach, ofState, sharedRule } from "../state/source/writing.ts";
import { AddProperty } from "./AddProperty.tsx";
import { Alike } from "./Alike.tsx";
import { Border } from "./Border.tsx";
import { holdsBoxes, Layout } from "./Layout.tsx";
import type { Look } from "./look.ts";
import { createOptional } from "./optional.ts";
import { Position } from "./Position.tsx";
import { Reach } from "./Reach.tsx";
import { scales, type Scale } from "./scales.ts";
import { Shadows } from "./Shadows.tsx";
import { Size, sizeOptions } from "./Size.tsx";
import { Space } from "./Space.tsx";
import { Steps } from "./Steps.tsx";
import { Typography } from "./Typography.tsx";
import { Value } from "./Value.tsx";

function Writes(props: { selector: string; file: string }) {
  return (
    <p class="text-small text-muted" title={props.file}>
      Changes every{" "}
      <span class="font-mono break-words text-ink" data-writes>
        {props.selector}
      </span>
    </p>
  );
}

const inWords = new Intl.ListFormat("en", { type: "conjunction" });

function InState(props: { properties: string[]; selector: string; file: string }) {
  return (
    <p class="text-small text-muted" title={props.file}>
      Only <span class="font-mono break-words">{props.selector}</span> takes{" "}
      {inWords.format(props.properties)}
    </p>
  );
}

// The look of an element. Its values show when the source has a place to write
// them, the steps when it states Tailwind classes, and either can be missing.
export function Style(props: { isWritable: boolean; look: Look }) {
  const look = props.look;

  const hasSteps = () => info()?.tailwind === true && sharedClasses() !== null;
  const steps = (scale: Scale) => (
    <Show when={hasSteps()}>
      <Steps scale={scale} />
    </Show>
  );
  const optional = createOptional(look);

  const group = (
    label: string,
    values: () => JSX.Element,
    scale?: Scale,
    aside?: () => JSX.Element,
  ) => (
    <Show when={props.isWritable || (scale && hasSteps())}>
      <Field label={label} aside={props.isWritable && aside?.()}>
        <Show when={props.isWritable}>{values()}</Show>
        {scale && steps(scale)}
      </Field>
    </Show>
  );

  return (
    <div data-style>
      <Show when={props.isWritable && (sharedRule() ?? narrowReach() ?? alike().length > 0)}>
        <div class="grid gap-2 border-b border-line p-3">
          <Show when={sharedRule()}>{(rule) => <Writes {...rule()} />}</Show>
          <For each={ofState()}>{(rule) => <InState {...rule} />}</For>
          <Show when={alike().length > 0}>
            <Alike count={alike().length} />
          </Show>
          <Show when={narrowReach()}>{(label) => <Reach narrow={label()} />}</Show>
        </div>
      </Show>

      {group("Layout", () => (
        <>
          <Layout look={look} />
          <Show when={holdsBoxes(look)}>{steps(scales.gap)}</Show>
        </>
      ))}

      {group("Position", () => (
        <Position look={look} />
      ))}

      {group(
        "Size",
        () => (
          <Size look={look} optional={optional} />
        ),
        undefined,
        () => (
          <AddProperty group="Size" all={sizeOptions} optional={optional} />
        ),
      )}

      {group(
        "Space",
        () => (
          <Space look={look} />
        ),
        scales.padding,
        () => (
          <IconButton
            icon={Evenly}
            label="Keep equal sides equal"
            class="aria-pressed:bg-transparent aria-pressed:text-accent-ink"
            aria-pressed={areSidesApart() ? "false" : "true"}
            onClick={() => setSidesApart(!areSidesApart())}
          />
        ),
      )}
      {group(
        "Text",
        () => (
          <Typography look={look} />
        ),
        scales.text,
      )}

      {group(
        "Fill and corners",
        () => (
          <div class="grid grid-cols-2 gap-1.5">
            <div class="col-span-2 flex">
              <Value of="background-color" look={look} sign={<Icon icon={Fill} size={13} />} />
            </div>
            <Value of="border-radius" look={look} sign={<Icon icon={Radius} size={13} />} />
            <Value of="opacity" look={look} sign={<Icon icon={Blend} size={13} />} />
          </div>
        ),
        scales.radius,
      )}

      <Show when={props.isWritable}>
        <Border look={look} />
        <Shadows look={look} hasSteps={hasSteps()} />
      </Show>
    </div>
  );
}
