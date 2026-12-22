import { For } from "solid-js";
import type { Distance, Distances } from "./distances.ts";
import { place, scaled, type Rect } from "./spacing.ts";

const BESIDE = 4;

const rounded = (value: number) => Math.round(value * 10) / 10;

function besideLine({ along }: Distance) {
  return along === "x"
    ? { left: "50%", top: `${BESIDE}px`, transform: "translateX(-50%)" }
    : { top: "50%", left: `${BESIDE}px`, transform: "translateY(-50%)" };
}

export function Ruler(props: { frame: Rect; scale: number; found: Distances }) {
  return (
    <div class="absolute overflow-hidden" style={place(props.frame)} data-distances>
      <For each={props.found.reach}>
        {(line) => (
          <div
            class="absolute border-t border-l border-dashed border-red-600"
            style={place(scaled(line, props.scale))}
          />
        )}
      </For>

      <For each={props.found.lines}>
        {(line) => (
          <div
            class="absolute min-h-px min-w-px bg-red-600"
            data-distance={line.along}
            style={place(scaled(line, props.scale))}
          >
            <span
              class="absolute rounded bg-red-600 px-1 font-mono whitespace-nowrap text-white"
              style={{ ...besideLine(line), "font-size": "10px", "line-height": "16px" }}
            >
              {rounded(line.value)}
            </span>
          </div>
        )}
      </For>
    </div>
  );
}
