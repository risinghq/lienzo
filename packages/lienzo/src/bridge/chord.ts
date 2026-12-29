import type { Key } from "./protocol.ts";

type Pressed = Omit<Key, "type">;

const DIGIT = /^(?:Digit|Numpad)(\d)$/;

const LETTER = /^Key([A-Z])$/;

// A digit is read from its place on the keyboard: with Shift, its key is a sign
// that differs from layout to layout. So is a letter that Alt turns into
// another character, as ⌥C is `ç` on a Mac.
function nameOf({ key, code, altKey }: Pressed): string {
  const digit = DIGIT.exec(code)?.[1];
  if (digit !== undefined) return digit;
  if (key === " ") return "Space";

  const letter = altKey && !/^[a-z]$/i.test(key) ? LETTER.exec(code)?.[1] : undefined;
  if (letter !== undefined) return letter;

  return key.length === 1 ? key.toUpperCase() : key;
}

// A sign already says whether it takes Shift, which differs from layout to
// layout too.
const isSign = (name: string) =>
  name.length === 1 && name.toLowerCase() === name && !/\d/.test(name);

// What was pressed, as `Ctrl+Shift+Z`. ⌘ counts as Ctrl.
export function chordOf(pressed: Pressed): string {
  const name = nameOf(pressed);
  const held = [
    (pressed.ctrlKey || pressed.metaKey) && "Ctrl",
    pressed.altKey && "Alt",
    pressed.shiftKey && !isSign(name) && "Shift",
  ];

  return [...held.filter(Boolean), name].join("+");
}
