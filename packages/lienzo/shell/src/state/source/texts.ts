import type { TextData, TextPiece, TextPlace } from "../../../../src/protocol.ts";
import { readSource } from "../../api.ts";
import { createAnswer } from "../lib/answer.ts";
import { ask } from "../frames/bridge.ts";
import { revision } from "./edits.ts";
import { pageChanges } from "../frames/layers.ts";
import { isSame, selected, type Target } from "../frames/selection.ts";

// The only place, or the only likely one. With none or several the user picks.
export function expected(places: TextPlace[]): TextPlace | undefined {
  const candidates = places.length > 1 ? places.filter(({ likely }) => likely) : places;

  return candidates.length === 1 ? candidates[0] : undefined;
}

async function piecesOf(target: Target): Promise<{ target: Target; pieces: TextPiece[] }> {
  const shown = await ask(target.frame, "texts", { ref: target }).catch(() => []);
  const result = await readSource("text.get", { at: target.at, shown: JSON.stringify(shown) });

  return { target, pieces: result.ok ? (result.data as TextData).pieces : [] };
}

const found = createAnswer(() => {
  revision();
  pageChanges();
  const target = selected();

  return target?.at ? piecesOf(target) : undefined;
});

// The text of the selected element, piece by piece, with what data and props
// bring to it.
export function pieces(): TextPiece[] {
  const last = found();

  return last && isSame(last.target, selected()) ? last.pieces : [];
}
