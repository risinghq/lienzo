import { createResource } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import type { TokenData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { revision } from "./edits.ts";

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

async function declared() {
  const result = await read("token.list", {});
  setHeld("all", reconcile(result.ok ? identified(result.data as TokenData[]) : [], { key: "id" }));
}

const [list] = createResource(revision, declared);

// The value of each token without a theme.
export const tokens = () => held.all.filter(({ theme }) => theme === undefined);

// The values themes give a token. They stand under its declaration in the same
// file, or under its first one when that file holds only the theme's.
export function themesOf(token: TokenData): TokenData[] {
  const bases = tokens().filter(({ name }) => name === token.name);
  const homeOf = (file: string) => bases.find((base) => base.file === file) ?? bases[0];

  return held.all.filter(
    ({ name, theme, file }) => name === token.name && theme !== undefined && homeOf(file) === token,
  );
}

export const readingTokens = () => list.loading;
