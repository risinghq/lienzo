import { createResource } from "solid-js";
import type { TextData, TextPiece, TextPlace } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { ask } from "./bridge.ts";
import { revision } from "./edits.ts";
import { pageChanges } from "./layers.ts";
import { isSame, selected, type Target } from "./selection.ts";

// The only place, or the only likely one. With none or several the user picks.
export function expected(places: TextPlace[]): TextPlace | undefined {
  const candidates = places.length > 1 ? places.filter(({ likely }) => likely) : places;

  return candidates.length === 1 ? candidates[0] : undefined;
}

async function piecesOf(target: Target): Promise<TextPiece[]> {
  const shown = await ask(target.frame, "texts", { ref: target }).catch(() => []);
  const result = await read("text.get", { at: target.at, shown: JSON.stringify(shown) });

  return result.ok ? (result.data as TextData).pieces : [];
}

const [found] = createResource(
  () => {
    const target = selected();
    return target?.at ? { target, revision: revision(), page: pageChanges() } : undefined;
  },
  async ({ target }) => ({ target, pieces: await piecesOf(target) }),
);

// The text of the selected element, piece by piece, with what data and props
// bring to it.
export function pieces(): TextPiece[] {
  const last = found.latest;

  return last && isSame(last.target, selected()) ? last.pieces : [];
}
