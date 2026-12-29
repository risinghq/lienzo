export type Shadow = {
  inset: boolean;
  x: string;
  y: string;
  blur: string;
  spread: string;
  color: string;
};

const LENGTH = /^[-+]?(\d|\.\d)/;

// The parts between separators that no parenthesis holds.
export function partsOf(text: string, separator: RegExp): string[] {
  const parts = [""];
  let depth = 0;

  for (const char of text) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;

    if (depth === 0 && separator.test(char)) parts.push("");
    else parts[parts.length - 1] += char;
  }

  return parts.map((part) => part.trim()).filter(Boolean);
}

function shadowOf(layer: string): Shadow | undefined {
  const parts = partsOf(layer, /\s/);
  const lengths = parts.filter((part) => LENGTH.test(part));
  const colors = parts.filter((part) => !LENGTH.test(part) && part !== "inset");

  const [x, y, blur = "0px", spread = "0px"] = lengths;
  if (!x || !y || lengths.length > 4 || colors.length > 1) return undefined;

  const color = colors[0] ?? "currentcolor";

  return { inset: parts.includes("inset"), x, y, blur, spread, color };
}

const isNothing = ({ x, y, blur, spread, color }: Shadow) =>
  [x, y, blur, spread].every((length) => Number.parseFloat(length) === 0) &&
  /^(transparent|#0000|#00000000|rgba\(0, 0, 0, 0\))$/.test(color);

// The layers of a `box-shadow`, first on top, or undefined when one is not
// written out, as `var(--shadow-card)`. Tailwind fills its unused layers with
// shadows that draw nothing.
export function shadowsOf(value: string): Shadow[] | undefined {
  if (value === "" || value === "none") return [];

  const layers = partsOf(value, /,/).map(shadowOf);
  if (!layers.every((layer) => layer !== undefined)) return undefined;

  return layers.filter((layer) => !isNothing(layer));
}

export function printShadows(shadows: Shadow[]): string {
  const layers = shadows.map(({ inset, x, y, blur, spread, color }) =>
    [inset && "inset", x, y, blur, Number.parseFloat(spread) !== 0 && spread, color]
      .filter(Boolean)
      .join(" "),
  );

  return layers.join(", ") || "none";
}
