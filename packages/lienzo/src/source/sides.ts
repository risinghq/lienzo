// `padding` and `margin` state four sides in one value, and an edit names one.

const SIDES = ["top", "right", "bottom", "left"];
const ONE_SIDE = /^(padding|margin)-(top|right|bottom|left)$/i;

// The values of a shorthand, split at the spaces outside brackets.
const valuesIn = (value: string): string[] =>
  value.match(/(?:[^\s()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/g) ?? [];

// The shorthand that states this side, and the side's place in it.
export function shorthandOf(property: string): { shorthand: string; side: number } | undefined {
  const [, shorthand, side] = ONE_SIDE.exec(property) ?? [];
  if (!shorthand || !side) return undefined;

  return { shorthand: shorthand.toLowerCase(), side: SIDES.indexOf(side.toLowerCase()) };
}

// The shorthand's value with one side set, in as few values as say it.
// Undefined for a value that cannot be told apart by side: a lone `var()` may
// hold several.
export function withSide(value: string, side: number, next: string): string | undefined {
  const values = valuesIn(value);
  const isLoneVariable = values.length === 1 && /^var\(/i.test(values[0]!);
  if (values.length === 0 || values.length > 4 || isLoneVariable) return undefined;
  if (value.includes("!") || next.includes("!") || valuesIn(next).length !== 1) return undefined;

  const [top = "", right = top, bottom = top, left = right] = values;
  const sides = [top, right, bottom, left].with(side, next);

  return shortest(sides);
}

function shortest([top, right, bottom, left]: string[]): string {
  if (left !== right) return [top, right, bottom, left].join(" ");
  if (bottom !== top) return [top, right, bottom].join(" ");

  return right === top ? top! : `${top} ${right}`;
}
