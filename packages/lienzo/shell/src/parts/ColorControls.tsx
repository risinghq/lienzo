import { createEffect, createMemo } from "solid-js";
import { changeColor, clamp, oklch, rounded, writeColor, type Color } from "./color.ts";
import { ColorSurface, type ColorGesture } from "./ColorSurface.tsx";
import styles from "./ColorControls.module.css";

const direction = (key: string) => (key === "ArrowLeft" || key === "ArrowDown" ? -1 : 1);

export function ColorControls(
  props: ColorGesture & { color: Color; change: (color: Color) => void },
) {
  let canvas!: HTMLCanvasElement;
  const coordinates = () => oklch(props.color);
  const lightness = () => coordinates().l ?? 0;
  const chroma = () => coordinates().c ?? 0;
  const hue = createMemo(() => coordinates().h ?? 0);
  const alpha = () => props.color.alpha ?? 1;
  const mostChroma = createMemo(() => Math.max(0.4, chroma()));
  const change = (patch: Parameters<typeof changeColor>[1]) =>
    props.change(changeColor(props.color, patch));

  function draw(angle: number, most: number) {
    const brush = canvas.getContext("2d");
    if (!brush) return;

    for (let y = 0; y < canvas.height; y += 2) {
      for (let x = 0; x < canvas.width; x += 2) {
        brush.fillStyle = `oklch(${1 - y / (canvas.height - 2)} ${(most * x) / (canvas.width - 2)} ${angle})`;
        brush.fillRect(x, y, 2, 2);
      }
    }
  }

  createEffect(
    () => [hue(), mostChroma()] as const,
    ([angle, most]) => draw(angle, most),
  );

  function areaStep(key: string, amount: number) {
    if (key === "Home" || key === "End") return change({ l: key === "Home" ? 0 : 1 });
    const step = direction(key) * amount;
    if (key === "ArrowUp" || key === "ArrowDown") change({ l: clamp(lightness() + step / 100) });
    else change({ c: clamp(chroma() + step / 1000, 0, mostChroma()) });
  }

  const hueStep = (key: string, amount: number) =>
    change({
      h: key === "Home" ? 0 : key === "End" ? 360 : (hue() + direction(key) * amount + 360) % 360,
    });
  const alphaStep = (key: string, amount: number) =>
    change({
      alpha:
        key === "Home" ? 0 : key === "End" ? 1 : clamp(alpha() + (direction(key) * amount) / 100),
    });
  const opaque = () => writeColor({ ...props.color, alpha: 1 }, "oklch");

  return (
    <div class={styles.controls}>
      <span class={styles.label}>Lightness and chroma</span>
      <ColorSurface
        {...props}
        name="Lightness and chroma"
        value={lightness() * 100}
        max={100}
        words={`${rounded(lightness() * 100)} percent lightness, ${rounded(chroma())} chroma`}
        x={chroma() / mostChroma()}
        y={1 - lightness()}
        step={areaStep}
        point={(x, y) => change({ l: rounded(1 - y), c: rounded(x * mostChroma()) })}
      >
        <canvas ref={canvas} class={styles.plane} width="256" height="144" aria-hidden="true" />
      </ColorSurface>

      <span class={styles.label}>
        Hue <span>{Math.round(hue())}°</span>
      </span>
      <ColorSurface
        {...props}
        name="Hue"
        value={hue()}
        max={360}
        words={`${rounded(hue())} degrees hue`}
        x={hue() / 360}
        step={hueStep}
        point={(x) => change({ h: rounded(x * 360) })}
        background="linear-gradient(to right in oklch longer hue, oklch(70% 0.18 0), oklch(70% 0.18 360))"
      />

      <span class={styles.label}>
        Alpha <span>{Math.round(alpha() * 100)}%</span>
      </span>
      <ColorSurface
        {...props}
        name="Alpha"
        value={alpha() * 100}
        max={100}
        words={`${rounded(alpha() * 100)} percent opacity`}
        x={alpha()}
        step={alphaStep}
        point={(x) => change({ alpha: rounded(x) })}
        background={`linear-gradient(to right, transparent, ${opaque()}), repeating-conic-gradient(#fff 0% 25%, #aaa 0% 50%) 0 0 / 8px 8px`}
      />
    </div>
  );
}
