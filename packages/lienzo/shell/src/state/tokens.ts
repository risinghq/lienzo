import { createResource } from "solid-js";
import type { TokenData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { revision } from "./edits.ts";

async function read(): Promise<TokenData[]> {
  const result = await run("token.list", {});

  return result.ok ? (result.data as TokenData[]) : [];
}

const [list] = createResource(revision, read);

export const tokens = () => list.latest ?? [];

export const readingTokens = () => list.loading;
