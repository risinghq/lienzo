import path from "node:path";
import { sourceFiles } from "../project/files.ts";
import type { Project } from "../project/project.ts";
import type { TextData, TextPiece } from "../protocol.ts";
import { elementAt, type Element } from "../source/language.ts";
import { formatLocation, offsetOf, positionOf } from "../source/location.ts";
import { patchText } from "../source/patch.ts";
import { flat, type Named, type Piece } from "../source/pieces.ts";
import { refuse } from "../source/refusal.ts";
import { patchPiece, STATING, statedIn } from "../source/text.ts";
import { AT, need, type Command } from "./command.ts";
import { edit, editFile, open } from "./file.ts";

type Source = { file: string; source: string };
type Stated = Source & { piece: Named };

// A test or a story repeats the text of the page and does not draw it.
const REPEATS = /\.(test|spec|stories|d)\.[^.]+$/;

async function filesWith(project: Project, words: string[]): Promise<Source[]> {
  const files = await sourceFiles(project.root, ...STATING);
  const read = await Promise.all(
    files
      .filter((file) => !REPEATS.test(file))
      .map(async (file) => {
        const whole = path.resolve(project.root, file);
        return { file, source: project.staged?.get(whole) ?? (await Bun.file(whole).text()) };
      }),
  );

  return read.filter(({ source }) => words.some((word) => source.includes(word)));
}

// A file with a syntax error states nothing that can be edited.
function piecesOrNone({ file, source }: Source): Named[] {
  try {
    return statedIn(file, source);
  } catch {
    return [];
  }
}

const longestWord = (text: string) =>
  (text.match(/[\p{L}\p{N}]+/gu) ?? []).toSorted((a, b) => b.length - a.length)[0];

// Where the project states each text that an element shows and does not hold: a
// string under a name the element reads, or else an item of a list.
async function trace(
  project: Project,
  element: Element,
  shown: string[],
): Promise<(text: string) => Stated[]> {
  const names = element.keys();
  const words = shown.flatMap((text) => longestWord(text) ?? []);
  if (names.size === 0 || words.length === 0) return () => [];

  const stated = (await filesWith(project, words)).flatMap((file) =>
    piecesOrNone(file).map((piece) => ({ ...file, piece })),
  );

  return (text) => {
    const same = stated.filter(({ piece }) => flat(piece.value) === text);
    const keyed = same.filter(({ piece }) => piece.key !== undefined && names.has(piece.key));

    return keyed.length > 0 ? keyed : same.filter(({ piece }) => piece.key === undefined);
  };
}

const placeOf = ({ file, source, piece }: Source & { piece: Piece }) =>
  formatLocation({ file, ...positionOf(source, piece.start) });

const WORD = /[\p{L}\p{N}_$]+/gu;

// The element's own file declares the names of its own strings, so there a name
// counts from its second mention.
function isLikely({ file, piece }: Stated, element: Source): boolean {
  const [name] = piece.path;
  const mentions = (element.source.match(WORD) ?? []).filter((word) => word === name).length;

  return mentions > (file === element.file ? 1 : 0);
}

function shownOf(json: string | undefined): string[] {
  const texts: unknown = json === undefined ? [] : JSON.parse(json);
  if (!Array.isArray(texts) || !texts.every((text) => typeof text === "string")) {
    throw new Error("shown is not a JSON list of strings");
  }

  return [...new Set(texts.map(flat))].filter(Boolean);
}

export const textGet: Command = {
  name: "text.get",
  does: "Lists the pieces of text an element holds and where the source states each. Given what the page shows, it also finds text that comes from data or a prop.",
  params: { at: AT },
  optional: { shown: "what the page shows in the element, a JSON list of strings" },
  reads: true,

  async run(project, params) {
    const { location, source } = await open(project, need(params, "at"));
    const found = elementAt(source, location);
    if (!found.ok) return found;

    const { element } = found;
    const own = element.pieces.map((piece): TextPiece => ({
      text: flat(piece.value),
      places: [{ at: placeOf({ file: location.file, source, piece }), path: [], likely: true }],
      own: true,
    }));
    const rest = shownOf(params.shown).filter((text) => !own.some((one) => one.text === text));
    const placesOf = await trace(project, element, rest);
    const traced = rest.map((text): TextPiece => ({
      text,
      places: placesOf(text)
        .map((stated) => ({
          at: placeOf(stated),
          path: stated.piece.path,
          likely: isLikely(stated, { file: location.file, source }),
        }))
        .sort((a, b) => Number(b.likely) - Number(a.likely)),
      own: false,
    }));

    const data: TextData = {
      pieces: [...own, ...traced.filter(({ places }) => places.length > 0)],
    };

    return { ok: true, changed: [], data };
  },
};

export const textSet: Command = {
  name: "text.set",
  does: "Replaces the text of an element that holds only text. With `from` it replaces one piece: text beside elements, a string in an expression, or the string of the project that a prop or data brings to the element. When several places state the piece, `place` picks one; text.get lists them.",
  params: { at: AT, text: "the new text" },
  optional: {
    from: "the piece to replace, as the page shows it",
    place: "where the piece is written, as file:line:column, when several places state it",
  },

  async run(project, params) {
    const at = need(params, "at");
    const text = need(params, "text");
    if (params.from === undefined) {
      return edit(project, at, (source, location) => patchText(source, location, text));
    }

    const { location, source } = await open(project, at);
    const found = elementAt(source, location);
    if (!found.ok) return found;

    const { element } = found;
    const from = flat(params.from);
    const own = element.pieces.filter((piece) => flat(piece.value) === from);
    const places: Stated[] =
      own.length > 0
        ? own.map((piece) => ({ file: location.file, source, piece: { ...piece, path: [] } }))
        : (await trace(project, element, [from]))(from);

    if (places.length === 0) {
      return refuse(`"${from}" is no text the source states for <${element.name}>`);
    }

    const { place } = params;
    const chosen = places.filter((stated) => place === undefined || placeOf(stated) === place);
    const [only, ...others] = chosen;
    if (!only) {
      return refuse(
        `"${from}" is not written at ${place}, but at ${places.map(placeOf).join(", ")}`,
      );
    }
    if (others.length > 0) {
      return refuse(
        `"${from}" is written in more than one place: ${places.map(placeOf).join(", ")}`,
      );
    }

    const selected = only.file === location.file ? offsetOf(source, location) : undefined;

    return editFile(
      project,
      only.file,
      (now) =>
        now === only.source
          ? patchPiece(now, only.piece, text, selected)
          : refuse(`${only.file} changed; try again`),
      at,
    );
  },
};
