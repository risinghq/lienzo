import { createSignal, For, Show } from "solid-js";
import type { Finding } from "../../../src/bridge/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { Hint } from "../parts/Hint.tsx";
import { Place } from "../parts/Place.tsx";
import { frames } from "../state/frames/frames.ts";
import { reveal } from "../state/frames/reveal.ts";
import { review } from "../state/source/review.ts";
import { setHovered, setSelected, type Target } from "../state/frames/selection.ts";
import { fixStyle } from "../state/source/writing.ts";

const TITLES: Record<Finding["rule"], string> = {
  height: "Controls of two heights",
  line: "Off the shared edge",
  gap: "Uneven space",
  corner: "Corners that do not nest",
  capitals: "Spaced capitals",
  size: "A stray text size",
  radius: "A stray corner",
};

function Entry(props: { frame: string; finding: Finding }) {
  const [isFixing, setIsFixing] = createSignal(false);
  const target = (): Target => ({ frame: props.frame, ...props.finding.ref });

  function show() {
    setSelected(target());
    void reveal(props.frame, props.finding.ref);
  }

  async function fix({ property, value }: NonNullable<Finding["fix"]>) {
    setIsFixing(true);
    await fixStyle(target(), property, value).finally(() => setIsFixing(false));
  }

  return (
    <li
      class="flex items-start gap-2 border-b border-line px-3 py-2.5"
      data-finding={props.finding.rule}
      onPointerEnter={() => setHovered(target())}
      onPointerLeave={() => setHovered(undefined)}
    >
      <button type="button" class="min-w-0 flex-1 text-left" title="Show it" onClick={show}>
        <span class="block font-medium">{TITLES[props.finding.rule]}</span>
        <span class="block wrap-break-word text-muted">
          {props.finding.text}
          <Show when={props.finding.count > 1}>, in {props.finding.count} places</Show>
        </span>
        <Show when={props.finding.ref.at}>
          {(at) => (
            <span class="mt-0.5 block font-mono text-small break-all text-muted">
              <Place at={at()} />
            </span>
          )}
        </Show>
      </button>

      <Show when={props.finding.ref.at ? props.finding.fix : undefined}>
        {(wanted) => (
          <Button
            class="shrink-0"
            title={`Set ${wanted().property} to ${wanted().value}`}
            busy={isFixing() && "Fixing"}
            onClick={() => void fix(wanted())}
          >
            Fix
          </Button>
        )}
      </Show>
    </li>
  );
}

const keyOf = ({ rule, ref }: Finding) => `${rule} ${ref.at} ${ref.index}`;

export function Design() {
  const measured = () => frames.find(({ id }) => id === review()?.frame);

  return (
    <section aria-label="Design">
      <h2 class="px-3 pt-1 pb-1.5 text-muted">
        Design
        <Show when={measured()}>{(frame) => ` of ${frame().path} at ${frame().width} px`}</Show>
      </h2>

      <Show when={review()} fallback={<Hint>Measuring the page.</Hint>}>
        {(last) => (
          <Show
            when={last().findings.length > 0}
            fallback={<Hint>Heights, edges, spaces and corners agree.</Hint>}
          >
            <ul class="border-t border-line">
              <For each={last().findings} keyed={keyOf}>
                {(finding) => <Entry frame={last().frame} finding={finding()} />}
              </For>
            </ul>
          </Show>
        )}
      </Show>
    </section>
  );
}
