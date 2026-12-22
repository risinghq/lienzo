import { createResource } from "solid-js";
import type { TokenData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { revision } from "./edits.ts";

async function declared(): Promise<TokenData[]> {
  const result = await read("token.list", {});

  return result.ok ? (result.data as TokenData[]) : [];
}

const [list] = createResource(revision, declared);

export const tokens = () => list.latest ?? [];

export const readingTokens = () => list.loading;
