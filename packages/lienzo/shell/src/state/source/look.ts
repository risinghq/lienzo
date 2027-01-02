import { createSignal } from "solid-js";
import type { StyleDeclaration } from "../../../../src/protocol.ts";
import { setNotice, type Edit } from "../link/notice.ts";
import { detailOf, type Detail, type Styled } from "./read.ts";
import { selected } from "../frames/selection.ts";
import { placeOf, writeSelection } from "./writing.ts";
import { restingRules } from "../lib/written.ts";

// How an element looks, apart from its size and its place among others.
// `utilities` are the Tailwind classes that say it, for an element with a class
// list. `declarations` say it for any other, on every screen.
type Look = { utilities?: string[]; declarations: Pick<StyleDeclaration, "property" | "value">[] };

const [look, setLook] = createSignal<Look>();

export const hasStyle = () => look() !== undefined;

const OF_PLACE = [
  /^(?:(?:min|max)-)?(?:width|height|inline-size|block-size)$/,
  /^(?:aspect-ratio|position|top|right|bottom|left|order|z-index|float|clear)$/,
  /^(?:margin|inset)(?:-|$)/,
  /^flex(?:-grow|-shrink|-basis)?$/,
  /^(?:align|justify|place)-self$/,
  /^grid-(?:area|(?:row|column)(?:-start|-end)?)$/,
];

const isOfPlace = ({ property }: Look["declarations"][number]) =>
  OF_PLACE.some((pattern) => pattern.test(property));

function lookOf({ style, rules }: Detail): Look | undefined {
  if (!style) return undefined;
  if (style.source === "rule") {
    const all = restingRules(rules).flatMap(({ declarations }) => declarations);

    return { declarations: all.filter((one) => !isOfPlace(one)) };
  }

  const placing = new Set(style.declarations.filter(isOfPlace).map((one) => one.class));

  return {
    utilities: style.utilities.filter((name) => !placing.has(name)),
    // Tailwind's own variables mean nothing in a rule.
    declarations: style.declarations.filter(
      (one) => one.variant === "" && !placing.has(one.class) && !one.value.includes("--tw-"),
    ),
  };
}

export async function copyStyle() {
  const target = selected();
  const known = target && (await detailOf(target));
  const found = known && lookOf(known);

  if (!found || (found.declarations.length === 0 && !found.utilities?.length)) {
    setNotice("This element has no style to copy.");
    return;
  }

  setLook(found);
  setNotice("Style copied, without its size, margin and position.");
}

function editsTo(known: Styled, { utilities, declarations }: Look): (Edit | undefined)[] {
  const { at, style } = known;
  if (!style) return [undefined];
  if (style.source === "tailwind" && utilities) {
    return utilities.map((name) => ({ name: "class.set", params: { at, class: name } }));
  }

  return declarations.map(({ property, value }): Edit => {
    if (style.source === "tailwind") {
      return { name: "style.set", params: { at, property, value, variant: "" } };
    }

    const { file, selector } = placeOf(known, property) ?? style;
    return { name: "rule.set", params: { file, selector, condition: "", property, value } };
  });
}

export async function pasteStyle() {
  const copied = look();
  if (!copied) return;

  await writeSelection((known) => (known ? editsTo(known, copied) : [undefined]));
}
