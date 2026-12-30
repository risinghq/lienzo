import MagicString from "magic-string";
import { parseModule } from "./component.ts";
import { held } from "./held.ts";
import { languageOf, type Element } from "./language.ts";
import type { Patch } from "./patch.ts";
import { shifted, stringsIn, type Named, type Piece } from "./pieces.ts";
import { refuse, type Refusal } from "./refusal.ts";

// A string in code keeps the quotes it has.
function quoted(quote: string, text: string): string {
  const body = JSON.stringify(text).slice(1, -1);
  if (quote === '"') return `"${body}"`;

  const plain = body.replaceAll('\\"', '"').replaceAll(quote, `\\${quote}`);
  return quote + (quote === "`" ? plain.replaceAll("${", "\\${") : plain) + quote;
}

function written(source: string, piece: Piece, text: string): string | Refusal {
  const lead = /^\s*/.exec(piece.value)![0];
  const trail = /\s*$/.exec(piece.value)![0];
  const whole = lead + text.trim() + trail;

  if (piece.form === "string") return quoted(source[piece.start]!, whole);
  if (piece.form === "markup") {
    return /[{}<>]/.test(text) ? refuse("text with { } < or > needs an expression") : whole;
  }

  return /["{}\\`<>]/.test(text)
    ? refuse(`"${text}" needs an expression, not a quoted value`)
    : `"${whole}"`;
}

// Replaces one piece. `selected` is the offset of an element of the same file,
// which moves when the piece comes before it.
export function patchPiece(source: string, piece: Piece, text: string, selected?: number): Patch {
  if (!text.trim()) return refuse("the new text is empty");

  const next = written(source, piece, text);
  if (typeof next !== "string") return next;

  const code = new MagicString(source).overwrite(piece.start, piece.end, next).toString();
  if (selected === undefined || piece.start > selected) return { ok: true, code };

  return { ok: true, code, select: selected + code.length - source.length };
}

// What a component gets between its tags and through its attributes.
function given(element: Element): Named[] {
  if (element.host) return [];
  const tag = `<${element.name}>`;
  const attributes = element.attributes.flatMap(({ name, value }): Named[] => {
    if (value?.literal === undefined) return [];
    const { start, end, literal } = value;

    return [{ key: name, path: [tag, name], start, end, value: literal, form: "attribute" }];
  });

  return [
    ...element.pieces.map((piece) => ({ ...piece, key: "children", path: [tag] })),
    ...attributes,
  ];
}

const CODE = [".ts", ".js", ".mts", ".mjs"];

// The files that can state the text of a page.
export const STATING = [".tsx", ".jsx", ".svelte", ".vue", ".astro", ".json", ...CODE];

// Every string of a file that an element can show by name. Throws on a syntax
// error.
export const statedIn = held((file, source): Named[] => {
  if (file.endsWith(".json")) {
    return shifted(stringsIn(parseModule(`${file}.js`, `(${source})`)), -1);
  }
  if (CODE.some((extension) => file.endsWith(extension))) {
    return stringsIn(parseModule(file, source));
  }

  const found = languageOf(file);
  if (!found.ok) return [];
  const { language } = found;

  return [...language.strings(file, source), ...language.elements(file, source).flatMap(given)];
});
