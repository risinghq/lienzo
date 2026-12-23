import { For } from "solid-js";
import { worked } from "../parts/sum.ts";
import { TextField } from "../parts/TextField.tsx";
import { resize, type Frame } from "../state/frames.ts";
import { view } from "../state/view.ts";

type Side = "width" | "height";

// A side of the frame as a number to type over, or a sum, as `390*2`.
function Length(props: { frame: Frame; side: Side }) {
  const length = () => props.frame[props.side];

  function commit(field: HTMLInputElement) {
    const typed = Number.parseFloat(worked(field.value, `${length()}px`));
    if (typed > 0) resize(props.frame, { [props.side]: typed });

    field.value = String(length());
  }

  function leave(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    if (event.key === "Escape") event.currentTarget.value = String(length());

    event.currentTarget.blur();
  }

  return (
    <TextField
      value={length()}
      inputmode="numeric"
      aria-label={`Frame ${props.side}`}
      class="field-sizing-content w-auto min-w-6 border-transparent bg-transparent px-0.5 py-0 text-center hover:border-line"
      onChange={(event) => commit(event.currentTarget)}
      onKeyDown={leave}
    />
  );
}

export function Size(props: { frame: Frame }) {
  return (
    <span class="flex items-center">
      <Length frame={props.frame} side="width" />×
      <Length frame={props.frame} side="height" />
    </span>
  );
}

// How far from the page an edge can be grabbed, in pixels of the screen.
const GRIP = 10;

type Edge = { sides: Side[]; class: string; cursor: string };

const EDGES: Edge[] = [
  { sides: ["width"], class: "top-0 left-full h-full", cursor: "ew-resize" },
  { sides: ["height"], class: "top-full left-0 w-full", cursor: "ns-resize" },
  { sides: ["width", "height"], class: "top-full left-full", cursor: "nwse-resize" },
];

// The right edge, the bottom edge and the corner of a frame, outside its page.
// The left and top ones stay put, since the frames stand in a row.
export function Edges(props: { frame: Frame }) {
  const grip = (edge: Edge, side: Side) =>
    edge.sides.includes(side) ? `${GRIP / view().zoom}px` : undefined;

  function drag(event: PointerEvent & { currentTarget: HTMLElement }, { sides }: Edge) {
    if (event.button !== 0) return;
    event.preventDefault();

    const handle = event.currentTarget;
    const from = { x: event.clientX, y: event.clientY };
    const { width, height } = props.frame;

    const move = ({ clientX, clientY }: PointerEvent) => {
      const { zoom } = view();
      const size = {
        width: width + (clientX - from.x) / zoom,
        height: height + (clientY - from.y) / zoom,
      };
      resize(props.frame, Object.fromEntries(sides.map((side) => [side, size[side]])), false);
    };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      resize(props.frame, {});
    };

    handle.setPointerCapture(event.pointerId);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", stop, { once: true });
  }

  return (
    <For each={EDGES}>
      {(edge) => (
        <div
          class={`absolute hover:bg-accent/40 active:bg-accent/40 ${edge.class}`}
          style={{
            cursor: edge.cursor,
            width: grip(edge, "width"),
            height: grip(edge, "height"),
          }}
          data-edge={edge.sides.join(" ")}
          onPointerDown={(event) => drag(event, edge)}
        />
      )}
    </For>
  );
}
