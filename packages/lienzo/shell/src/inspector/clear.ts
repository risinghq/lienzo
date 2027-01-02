import { isStatedHere, setStyle, setStyles } from "../state/source/writing.ts";

// Takes away what the source states of a group of properties. What holds from
// elsewhere, as another rule, is overridden with `none` instead.
export function clearStyles(properties: string[], none: Record<string, string>) {
  const stated = properties.filter((property) => isStatedHere(property));
  const removed = Object.fromEntries(stated.map((property) => [property, ""]));

  return setStyles(stated.length > 0 ? removed : none);
}

// Writes a choice, where going back to `rest` takes the property away.
export const setOrClear = (property: string, value: string, rest: string) =>
  value === rest ? clearStyles([property], { [property]: rest }) : setStyle(property, value);
