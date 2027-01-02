import { createSignal, For, onSettled, Show } from "solid-js";
import { boxesOf } from "../state/frames/boxes.ts";
import { frames } from "../state/frames/frames.ts";
import { dragGuide } from "../state/gestures/guides.ts";
import { marksOn, RULER } from "../state/frames/rulers.ts";
import { scrollOf } from "../state/frames/scrolls.ts";
import { selected, selectedFrames } from "../state/frames/selection.ts";
import { view } from "../state/frames/view.ts";
import styles from "./Rulers.module.css";

type Axis = "x" | "y";

const lengthOf = (axis: Axis) => (axis === "x" ? "width" : "height");

// The frame a person works in, whose page the rulers then count from.
function counted() {
  const chosen = selectedFrames();
  const id = selected()?.frame ?? (chosen.length === 1 ? chosen[0] : undefined);

  return frames.find((frame) => frame.id === id);
}

function originOn(axis: Axis) {
  const frame = counted();
  const start = frame ? frame[axis] - scrollOf(frame.id)[axis] : 0;

  return view()[axis] + start * view().zoom;
}

// What the selection covers of the ruler.
function spanOn(axis: Axis) {
  const frame = counted();
  if (!frame) return undefined;

  const { zoom } = view();
  const start = view()[axis] + frame[axis] * zoom;
  const box = selected() && boxesOf(frame.id)?.selected;
  if (selected() && !box) return undefined;

  return box
    ? { start: start + box[axis] * zoom, length: box[lengthOf(axis)] * zoom }
    : { start, length: frame[lengthOf(axis)] * zoom };
}

// `along` is the way the ruler counts. A pull from it brings a guide that
// crosses that way.
function Ruler(props: { along: Axis; length: number }) {
  const isAcross = () => props.along === "x";
  const guide = () => (isAcross() ? "y" : "x");
  const moved = (by: number) => (isAcross() ? `translateX(${by}px)` : `translateY(${by}px)`);

  return (
    <div
      class={styles.ruler}
      data-axis={guide()}
      data-ruler={props.along}
      aria-hidden="true"
      onPointerDown={(event) => dragGuide(event, guide())}
    >
      <Show when={spanOn(props.along)}>
        {(span) => (
          <div
            class={styles.span}
            style={{
              [isAcross() ? "left" : "top"]: `${span().start}px`,
              [isAcross() ? "width" : "height"]: `${span().length}px`,
            }}
          />
        )}
      </Show>
      <For each={marksOn(originOn(props.along), props.length, view().zoom)}>
        {(mark) => (
          <span
            class={styles.mark}
            style={{ transform: moved(Math.round(originOn(props.along) + mark * view().zoom)) }}
          >
            {mark}
          </span>
        )}
      </For>
    </div>
  );
}

export function Rulers() {
  const [size, setSize] = createSignal({ width: innerWidth, height: innerHeight });

  onSettled(() => {
    const measure = () => setSize({ width: innerWidth, height: innerHeight });
    window.addEventListener("resize", measure);

    return () => window.removeEventListener("resize", measure);
  });

  return (
    <div style={{ "--ruler": `${RULER}px` }}>
      <Ruler along="x" length={size().width} />
      <Ruler along="y" length={size().height} />
      <div class={styles.corner} />
    </div>
  );
}
