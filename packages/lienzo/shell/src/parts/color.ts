// Words CSS takes as a colour that name none by themselves.
const RELATIVE = /^(inherit|initial|unset|revert|revert-layer|currentcolor|transparent)$/i;

let brush: CanvasRenderingContext2D | null | undefined;

// A pixel painted with it says what any notation comes to, `oklch()` too.
function pixelOf(color: string) {
  brush ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!brush) return undefined;

  brush.clearRect(0, 0, 1, 1);
  brush.fillStyle = color;
  brush.fillRect(0, 0, 1, 1);

  return brush.getImageData(0, 0, 1, 1).data;
}

const pair = (channel: number) => channel.toString(16).padStart(2, "0");

// The colour as `#rrggbb`, or nothing for one that lets light through and for
// what is no colour.
export function hexOf(value: string): string | undefined {
  const color = value.trim();
  if (color === "" || RELATIVE.test(color) || !CSS.supports("color", color)) return undefined;
  if (color.includes("var(")) return undefined;

  const [red, green, blue, alpha] = pixelOf(color) ?? [];
  if (alpha !== 255) return undefined;

  return `#${pair(red!)}${pair(green!)}${pair(blue!)}`;
}
