import type { JSX } from "@solidjs/web";
import { clamp } from "./color.ts";
import styles from "./ColorSurface.module.css";

export type ColorGesture = {
  begin: () => void;
  end: () => void;
  cancel: () => void;
};

export function ColorSurface(
  props: ColorGesture & {
    name: string;
    words: string;
    value: number;
    max: number;
    x: number;
    y?: number;
    background?: string;
    point: (x: number, y: number) => void;
    step: (key: string, amount: number) => void;
    children?: JSX.Element;
  },
) {
  let pointer: number | undefined;

  function release(handle: HTMLElement) {
    const held = pointer;
    pointer = undefined;
    if (held !== undefined && handle.hasPointerCapture(held)) handle.releasePointerCapture(held);
  }

  function point(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    const rect = event.currentTarget.getBoundingClientRect();
    props.point(
      clamp((event.clientX - rect.left) / rect.width),
      clamp((event.clientY - rect.top) / rect.height),
    );
  }

  function start(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (event.button !== 0 || pointer !== undefined) return;
    event.preventDefault();
    event.currentTarget.focus();
    props.begin();
    pointer = event.pointerId;
    event.currentTarget.setPointerCapture(pointer);
    point(event);
  }

  function key(event: KeyboardEvent & { currentTarget: HTMLDivElement }) {
    if (event.key === "Escape" && pointer !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      release(event.currentTarget);
      props.cancel();
      return;
    }
    if (pointer !== undefined) return;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key))
      return;

    event.preventDefault();
    props.begin();
    props.step(event.key, event.shiftKey ? 10 : 1);
    props.end();
  }

  return (
    <div
      role="slider"
      tabindex="0"
      aria-label={props.name}
      aria-valuemin={0}
      aria-valuemax={props.max}
      aria-valuenow={props.value}
      aria-valuetext={props.words}
      title={
        props.y === undefined
          ? "Arrow keys adjust the value. Shift steps by ten."
          : "Up and down adjust lightness. Left and right adjust chroma. Shift steps by ten."
      }
      class={props.y === undefined ? styles.track : styles.area}
      style={{ background: props.background }}
      onPointerDown={start}
      onPointerMove={(event) => {
        if (pointer === event.pointerId) point(event);
      }}
      onPointerUp={(event) => {
        if (pointer !== event.pointerId) return;
        release(event.currentTarget);
        props.end();
      }}
      onLostPointerCapture={() => {
        if (pointer === undefined) return;
        pointer = undefined;
        props.cancel();
      }}
      onPointerCancel={(event) => {
        release(event.currentTarget);
        props.cancel();
      }}
      onKeyDown={key}
    >
      {props.children}
      <span
        class={styles.thumb}
        style={{ left: `${props.x * 100}%`, top: `${(props.y ?? 0.5) * 100}%` }}
      />
    </div>
  );
}
