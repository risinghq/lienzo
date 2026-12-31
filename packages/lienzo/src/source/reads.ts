import { parseCss } from "./css.ts";
import { held } from "./held.ts";
import type { DesignSystem } from "./style.ts";

// Where a text reads a variable, by its offset.
export type Reading = { name: string; offset: number };

const VARIABLE = /(?<![\w-])--[a-zA-Z][\w-]*/g;

// `--gap: 4px`, `"--gap": 4` and `[--gap:4px]` set the variable.
const SETS = /^["']?\s*:/;

// In `wide ? "--gap" : "--tight"` the string is a value, not a key.
const CHOSEN = /\?\s*["']$/;

// How far back to look for the `?`, past a line break and its indent.
const BEFORE = 80;

const QUOTED = /"[^"]*"|'[^'\n]*'|`[^`]*`/g;
const APPLIED = /@apply\s[^;}]*/g;
const WORD = /[^\s"'`,;{}]+/g;

// What a file reads: the variables it names, and the words that can be classes.
export const readingsIn = held((file, source) => ({
  variables: variablesIn(source),
  words: wordsIn(source, file.endsWith(".css")),
}));

// Every place that names a variable without setting it.
function variablesIn(source: string): Reading[] {
  const isSet = (start: number, end: number) =>
    SETS.test(source.slice(end)) && !CHOSEN.test(source.slice(Math.max(0, start - BEFORE), start));

  return [...source.matchAll(VARIABLE)]
    .filter(({ 0: name, index }) => !isSet(index, index + name.length))
    .map(({ 0: name, index }) => ({ name, offset: index }));
}

// The words that can be Tailwind classes. In code they stand in a string, and
// in a stylesheet after `@apply`.
function wordsIn(source: string, isSheet: boolean): Reading[] {
  return [...source.matchAll(isSheet ? APPLIED : QUOTED)].flatMap(({ 0: text, index }) =>
    [...text.matchAll(WORD)].map((word) => ({ name: word[0], offset: index + word.index })),
  );
}

type Tokens = Map<string, string>;

const ALIAS = /^var\((--[\w-]+)\)$/;

// The tokens a class reads. Under `@theme inline` the CSS of `bg-primary` names
// the variable that `--color-primary` stands for, so the value the class names
// tells the token.
function readBy(design: DesignSystem, name: string, tokens: Tokens): string[] {
  const css = design.candidatesToCss([name])[0];
  if (!css) return [];

  const read = new Set(variablesIn(css).map((one) => one.name));
  const candidate = design.parseCandidate(name)[0];
  const value = candidate?.kind === "functional" ? candidate.value : null;
  const stands = (token: string, stated: string) =>
    value?.kind === "named" &&
    token.endsWith(`-${value.value}`) &&
    read.has(ALIAS.exec(stated)?.[1] ?? "");

  return [...tokens]
    .filter(([token, stated]) => read.has(token) || stands(token, stated))
    .map(([token]) => token);
}

type Known = { stamp: string; tokens: Map<string, string[]> };

const readings = new WeakMap<DesignSystem, Known>();

// Reads the classes of one design, each once: a project repeats a few hundred
// classes thousands of times. They are kept until a token changes.
export function classReader(design: DesignSystem, tokens: Tokens): (name: string) => string[] {
  const stamp = JSON.stringify([...tokens]);
  const before = readings.get(design);
  const known = before?.stamp === stamp ? before : { stamp, tokens: new Map<string, string[]>() };
  readings.set(design, known);

  return (name) => {
    const held = known.tokens.get(name) ?? readBy(design, name, tokens);
    known.tokens.set(name, held);

    return held;
  };
}

// The selector of the rule around each offset, or the at-rule for one in none.
export function rulesIn(file: string, source: string): (offset: number) => string {
  const rules: { start: number; end: number; name: string }[] = [];

  parseCss(file, source).walk((node) => {
    if (node.type !== "rule" && node.type !== "atrule") return;
    const start = node.source!.start!.offset;
    const name = node.type === "rule" ? node.selector : `@${node.name} ${node.params}`.trim();
    rules.push({ start, end: node.source!.end!.offset, name: name.replace(/\s+/g, " ") });
  });

  return (offset) =>
    rules.findLast(({ start, end }) => start <= offset && offset < end)?.name ?? "";
}
