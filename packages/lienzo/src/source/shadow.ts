import type { Rule } from "postcss";

// Tailwind draws rings and inset shadows with `box-shadow` too, so a utility
// sets its part as a variable, and the property puts the parts together.
const OWN = "--tw-shadow";
const COLOR = "--tw-shadow-color";

const NOTHING = "0 0 #0000";

function valueIn(rule: Rule, name: string): string | undefined {
  const found = rule.nodes.findLast((node) => node.type === "decl" && node.prop === name);

  return found?.type === "decl" ? found.value : undefined;
}

function closingOf(text: string, opening: number): number {
  let depth = 0;

  for (let at = opening; at < text.length; at += 1) {
    if (text[at] === "(") depth += 1;
    if (text[at] === ")") depth -= 1;
    if (depth === 0) return at;
  }

  return text.length;
}

// Each layer states its colour as `var(--tw-shadow-color, #000)`.
function colored(shadow: string, color: string | undefined): string {
  const start = `var(${COLOR}, `;
  const at = shadow.indexOf(start);
  if (at < 0) return shadow;

  const close = closingOf(shadow, at + "var".length);
  const written = color ?? shadow.slice(at + start.length, close);

  return shadow.slice(0, at) + written + colored(shadow.slice(close + 1), color);
}

// The colour a utility such as `shadow-black/5` gives to the shadow of another.
export function shadowColorOf(rule: Rule): string | undefined {
  const color = valueIn(rule, COLOR);

  return color?.replace(
    /^color-mix\(in oklab, (.+) var\(--tw-shadow-alpha\), transparent\)$/,
    "$1",
  );
}

// The shadow a utility draws, as `box-shadow` takes it, or undefined when it
// draws another part, as `ring-2` does.
export function shadowOf(rule: Rule, color: string | undefined): string | undefined {
  const own = valueIn(rule, OWN);
  if (own === undefined) return undefined;

  return own === NOTHING ? "none" : colored(own, color);
}
