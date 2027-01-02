import { createMemo, createRoot, createStore, reconcile, refresh } from "solid-js";
import type { TokenData } from "../../../../src/protocol.ts";
import { read } from "../../api.ts";
import { choiceOf, choicesOf, pageTheme } from "../../lib/themes.ts";
import { createAnswer } from "../lib/answer.ts";
import { revision } from "./edits.ts";
import { frames, type Frame } from "../frames/frames.ts";
import { listed } from "../lib/listed.ts";

type Held = TokenData & { id: string };

// The nth declaration of a token for a theme in a file is the same one after an
// edit, so its row stays, with what is typed in it.
function identified(tokens: TokenData[]): Held[] {
  const seen = new Map<string, number>();

  return tokens.map((token) => {
    const place = [token.file, token.name, token.theme ?? ""].join("\n");
    const nth = seen.get(place) ?? 0;
    seen.set(place, nth + 1);

    return { ...token, id: `${place}\n${nth}` };
  });
}

const [held, setHeld] = createStore<{ all: Held[] }>({ all: [] });

// Frames name their themes by the tokens, so a read that fails leaves the last.
async function declared() {
  const { items, problem } = await listed<TokenData>(read("token.list", {}));
  if (!problem) {
    setHeld((draft) => {
      reconcile(identified(items), "id")(draft.all);
    });
  }

  return { problem };
}

const list = createAnswer(() => {
  revision();

  return declared();
});

// Every declaration of each name, and the themes each stylesheet holds.
const byName = createRoot(() => createMemo(() => Map.groupBy(held.all, ({ name }) => name)));
const themed = createRoot(() =>
  createMemo(() => {
    const found = new Map<string, { theme: string; file: string }>();
    for (const { theme, file } of held.all) {
      if (theme !== undefined) found.set(`${file}\n${theme}`, { theme, file });
    }

    return found;
  }),
);

const themes = () => [...new Set([...themed().values()].map(({ theme }) => theme))];

// The value of each token without a theme.
export const tokens = () => held.all.filter(({ theme }) => theme === undefined);

// The values themes give a token. They stand under its declaration in the same
// file, or under its first one when that file holds only the theme's.
export function themesOf(token: TokenData): TokenData[] {
  const all = byName().get(token.name) ?? [];
  const bases = all.filter(({ theme }) => theme === undefined);
  const homeOf = (file: string) => bases.find((base) => base.file === file) ?? bases[0];

  return all.filter(({ theme, file }) => theme !== undefined && homeOf(file) === token);
}

// Every token with the value it has in a theme, or without one.
export const tokensIn = (theme?: string): TokenData[] =>
  theme === undefined
    ? tokens()
    : tokens().map(
        (token) => themesOf(token).findLast((candidate) => candidate.theme === theme) ?? token,
      );

// The themes a frame on the canvas shows that give the token no value, each as
// the key `placeOf` reads: a key keeps its row while the files change.
export function missingFor(token: TokenData): string[] {
  const open = new Set(frames.map(({ theme }) => theme));
  const all = byName().get(token.name) ?? [];
  if (all.find(({ theme }) => theme === undefined) !== token) return [];

  const given = new Set(all.map(({ theme }) => theme));
  const wanted = [...themed()].filter(
    ([, { theme }]) => open.has(choiceOf(theme)) && choiceOf(theme) && !given.has(theme),
  );
  const beside = wanted.filter(([, { file }]) => file === token.file);

  return (beside.length > 0 ? beside : wanted).map(([key]) => key);
}

export const placeOf = (key: string) => themed().get(key);

export const themeChoices = () => choicesOf(themes());

export const themeOf = ({ theme }: Pick<Frame, "theme">) =>
  theme === undefined ? undefined : pageTheme(theme, themes());

export const readingTokens = () => list() === undefined;
export const tokensProblem = () => list()?.problem;
export const readTokensAgain = () => void refresh(list);
