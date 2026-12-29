import { readColor } from "./color.ts";
import { colorBranches, resolveColor, type ColorToken } from "./colorValue.ts";

const contextual = new Set([
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
  "currentcolor",
]);

export const isColor = (value: string) =>
  colorBranches(value).every(
    (branch) => !contextual.has(branch.trim().toLowerCase()) && CSS.supports("color", branch),
  );

// Whether a property holds colours and nothing else. `border-color` does.
// `border` takes a colour too, beside a width and a style. A custom property
// takes any text.
function holdsColor(property: string): boolean {
  if (property.startsWith("--")) return false;

  const { style } = document.createElement("span");
  style.setProperty(property, "#000");

  return style.length > 0 && [...style].every((longhand) => CSS.supports(longhand, "#000"));
}

// Whether a value is set with the colour picker, and not from a list of tokens.
export const isPicked = (property: string | undefined, value: string, tokens: ColorToken[]) =>
  isColor(resolveColor(value, tokens)) || (property !== undefined && holdsColor(property));

export function previewColor(value: string) {
  const parsed = readColor(value);
  if (parsed) return parsed;
  if (!isColor(value)) return undefined;

  const probe = document.createElement("span");
  probe.hidden = true;
  probe.style.color = value;
  document.body.append(probe);
  const color = readColor(getComputedStyle(probe).color);
  probe.remove();

  return color;
}
