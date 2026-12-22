import type { TokenData } from "../../../src/protocol.ts";

export type Fitting = { name: string; value: string };

const SIZE = /^(min-|max-)?(width|height)$/;
const NEVER = /^$/;

// The namespaces of a Tailwind theme whose values are lengths or numbers, with
// the properties each is meant for. By type alone, a text size fits a padding.
const MEANT: Record<string, RegExp> = {
  spacing:
    /^(padding|margin|inset|top|right|bottom|left|gap|row-gap|column-gap)|^(min-|max-)?(width|height)$/,
  text: /^font-size$/,
  radius: /radius$/,
  leading: /^line-height$/,
  tracking: /^letter-spacing$/,
  font: /^font-/,
  container: SIZE,
  breakpoint: NEVER,
  blur: NEVER,
  perspective: /^perspective$/,
};

const ALIAS = /^var\((--[\w-]+)\)$/;
const PAIRED = /^--.+--/;

const aliasOf = (value: string) => ALIAS.exec(value.trim())?.[1];

function resolved(tokens: TokenData[], value: string): string {
  const seen = new Set<string>();
  let current = value;

  for (let name = aliasOf(current); name && !seen.has(name); name = aliasOf(current)) {
    seen.add(name);
    current = tokens.find((token) => token.name === name)?.value ?? current;
  }

  return current;
}

function isMeant(name: string, property: string): boolean {
  const namespace = /^--([a-z]+)/.exec(name)?.[1] ?? "";

  return Object.hasOwn(MEANT, namespace) ? MEANT[namespace]!.test(property) : true;
}

// The tokens a property can take, each with the value it comes to. A token
// that belongs to another, as `--text-lg--line-height`, is left out.
export function fitting(tokens: TokenData[], property: string): Fitting[] {
  const found = new Map<string, Fitting>();

  for (const { name, value: stated } of tokens) {
    if (found.has(name) || PAIRED.test(name) || !isMeant(name, property)) continue;

    const value = resolved(tokens, stated);
    if (!aliasOf(value) && CSS.supports(property, value)) found.set(name, { name, value });
  }

  return [...found.values()];
}

// The token a value stands for: the one it names, or else those that come to
// the same computed value.
export function standingFor(fits: Fitting[], property: string, value: string): string[] {
  const named = aliasOf(value);
  if (named) return fits.some((token) => token.name === named) ? [named] : [];
  if (!value) return [];

  const probe = document.body.appendChild(document.createElement("div"));
  probe.hidden = true;

  const computed = (text: string) => {
    probe.style.setProperty(property, text);
    return getComputedStyle(probe).getPropertyValue(property);
  };
  const wanted = computed(value);
  const same = fits.filter((token) => computed(token.value) === wanted);

  probe.remove();

  return same.map((token) => token.name);
}
