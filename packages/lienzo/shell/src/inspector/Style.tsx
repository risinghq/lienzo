import Blend from "lucide-solid/icons/blend";
import Fill from "lucide-solid/icons/paint-bucket";
import Radius from "lucide-solid/icons/square-round-corner";
import { Show, type JSX } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { Letter } from "../parts/Glyphs.tsx";
import { info } from "../state/project.ts";
import type { Target } from "../state/selection.ts";
import { narrowReach, sharedRule } from "../state/writing.ts";
import { classesIn } from "./Classes.tsx";
import { holdsBoxes, Layout } from "./Layout.tsx";
import { lookOf } from "./look.ts";
import { Reach } from "./Reach.tsx";
import { scales, type Scale } from "./scales.ts";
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

// The look of an element. Its values show when the source has a place to write
// them, the steps when it states Tailwind classes, and either can be missing.
export function Style(props: { target: Target; classes: string | null; isWritable: boolean }) {
  const look = lookOf(() => props.target);

  const hasSteps = () => props.classes !== null && info()?.tailwind === true;
  const steps = (scale: Scale) => (
    <Show when={hasSteps()}>
      <Steps at={props.target.at} scale={scale} classes={classesIn(props.classes ?? "")} />
    </Show>
  );
  const group = (label: string, values: () => JSX.Element, scale?: Scale) => (
    <Show when={props.isWritable || (scale && hasSteps())}>
      <Field label={label}>
        <Show when={props.isWritable}>{values()}</Show>
        {scale && steps(scale)}
      </Field>
    </Show>
  );

  return (
    <div data-style>
      <Show when={props.isWritable && (sharedRule() ?? narrowReach())}>
        <div class="grid gap-2 border-b border-line p-3">
          <Show when={sharedRule()}>{(rule) => <Writes {...rule()} />}</Show>
          <Show when={narrowReach()}>{(label) => <Reach narrow={label()} />}</Show>
        </div>
      </Show>

      {group("Layout", () => (
        <>
          <Layout look={look} />
          <Show when={holdsBoxes(look)}>{steps(scales.gap)}</Show>
        </>
      ))}

      {group("Size", () => (
        <div class="grid grid-cols-2 gap-1.5">
          <Value of="width" look={look} sign={<Letter>W</Letter>} />
          <Value of="height" look={look} sign={<Letter>H</Letter>} />
        </div>
      ))}

      {group(
        "Space",
        () => (
          <Space look={look} />
        ),
        scales.padding,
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
              <Value of="background-color" look={look} sign={<Fill size={13} />} />
            </div>
            <Value of="border-radius" look={look} sign={<Radius size={13} />} />
            <Value of="opacity" look={look} sign={<Blend size={13} />} />
          </div>
        ),
        scales.radius,
      )}
    </div>
  );
}
