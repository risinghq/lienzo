import { For, Show, untrack } from "solid-js";
import {
  dragged,
  dragGuide,
  guideLines,
  isSameLine,
  nudgeGuide,
  onScreen,
  removeGuide,
  type GuideLine,
} from "../state/gestures/guides.ts";
import styles from "./GuideLines.module.css";

const FAR = 10;

const BACK = ["ArrowLeft", "ArrowUp"];
const ON = ["ArrowRight", "ArrowDown"];

type Shown = NonNullable<ReturnType<typeof onScreen>>;

function placed(axis: GuideLine["axis"], { at, from = 0, length }: Shown) {
  const extent = length === undefined ? "100%" : `${length}px`;

  return axis === "x"
    ? { left: `${at}px`, top: `${from}px`, height: extent }
    : { top: `${at}px`, left: `${from}px`, width: extent };
}

const keyOf = ({ axis, at, frame }: GuideLine) => `${frame ?? ""} ${axis} ${at}`;

function press(event: KeyboardEvent, line: GuideLine) {
  const by = BACK.includes(event.key) ? -1 : ON.includes(event.key) ? 1 : 0;
  const removes = event.key === "Delete" || event.key === "Backspace";
  if (by === 0 && !removes) return;

  // The canvas would move or delete what is selected.
  event.preventDefault();
  event.stopPropagation();
  if (removes) return removeGuide(line);

  const layer = (event.currentTarget as HTMLElement).parentElement!;
  const moved = nudgeGuide(line, by * (event.shiftKey ? FAR : 1));
  // It is drawn anew at its place, and keeps the focus there.
  layer.querySelector<HTMLElement>(`[data-guide-line="${CSS.escape(keyOf(moved))}"]`)?.focus();
}

function Line(props: { line: GuideLine }) {
  // Another place, axis or page is another line.
  const { axis, frame } = untrack(() => props.line);
  const name = axis === "x" ? "Vertical guide" : "Horizontal guide";

  return (
    <Show when={onScreen(props.line)}>
      {(shown) => (
        <div
          class={styles.guide}
          style={placed(axis, shown())}
          role="slider"
          tabindex="0"
          aria-label={frame === undefined ? name : `${name} of a page`}
          aria-orientation={axis === "x" ? "horizontal" : "vertical"}
          aria-valuenow={props.line.at}
          aria-valuetext={`${props.line.at} px`}
          data-axis={axis}
          data-guide-line={keyOf(props.line)}
          data-in-page={frame === undefined ? undefined : ""}
          data-moving={isSameLine(dragged()?.from, props.line) ? "" : undefined}
          onPointerDown={(event) => dragGuide(event, axis, props.line)}
          onKeyDown={(event) => press(event, props.line)}
        >
          <span class={`${styles.place} font-mono text-tag`}>{props.line.at}</span>
        </div>
      )}
    </Show>
  );
}

export function GuideLines() {
  return (
    <div class={styles.layer}>
      <For each={guideLines()} keyed={keyOf}>
        {(line) => <Line line={line()} />}
      </For>

      <Show when={dragged()}>
        {(now) => (
          <Show when={onScreen(now().line)}>
            {(shown) => (
              <div
                class={styles.dragged}
                style={placed(now().line.axis, shown())}
                data-axis={now().line.axis}
                data-in-page={now().line.frame === undefined ? undefined : ""}
                data-leaving={now().isLeaving ? "" : undefined}
              >
                <span class={`${styles.place} font-mono text-tag`}>{now().line.at}</span>
              </div>
            )}
          </Show>
        )}
      </Show>
    </div>
  );
}
