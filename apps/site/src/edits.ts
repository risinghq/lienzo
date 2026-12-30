// The edits the pages offer on the shop. Each one can say from the source which
// of its values is made, so a button never claims what the code does not say.
import type { Playground, Result } from "./playground.ts";

const HOME = "src/pages/Home.tsx";
const STYLE = "src/style.css";
const MEDIUM = "768";

const HEADLINE = "<h1 ";
const PARAGRAPH = '<p className="max-w-md';
const BUTTONS = '<div className="flex gap-3">';
const LARGE_BUTTON = '<Button size="large">';

export type Edit = {
  // What the shop starts with.
  start: string;

  valueNow: (shop: Playground) => string | undefined;
  write: (shop: Playground, value: string) => Promise<Result>;
};

// The value whose words stand on the line. `text-6xl` is not in `md:text-6xl`.
const valueOnLine =
  (file: string, line: string, written: Record<string, string>) => (shop: Playground) => {
    const text = shop
      .read(file)
      .split("\n")
      .find((one) => one.includes(line));

    return Object.keys(written).find((value) =>
      new RegExp(`(?<![\\w:-])${written[value]}(?![\\w-])`).test(text ?? ""),
    );
  };

const size: Edit = {
  start: "48px",
  valueNow: valueOnLine(HOME, HEADLINE, {
    "36px": "text-4xl",
    "60px": "text-6xl",
    "72px": "text-7xl",
  }),
  write: (shop, value) =>
    shop.run("style.set", { at: shop.locate(HOME, HEADLINE), property: "font-size", value }),
};

const wide: Edit = {
  start: "96px",
  valueNow: valueOnLine(HOME, HEADLINE, { "60px": "md:text-6xl", "128px": "md:text-9xl" }),
  write: (shop, value) =>
    shop.run("style.set", {
      at: shop.locate(HOME, HEADLINE),
      property: "font-size",
      value,
      breakpoint: MEDIUM,
    }),
};

const colour: Edit = {
  start: "#f4b8a4",
  valueNow: valueOnLine(STYLE, "--color-blossom:", {
    "#e3ac3f": "#e3ac3f",
    "#a9c4a0": "#a9c4a0",
    "#9db8d2": "#9db8d2",
  }),
  write: (shop, value) => shop.run("token.set", { name: "--color-blossom", value }),
};

const button: Edit = {
  start: "See the prints",
  valueNow: valueOnLine(HOME, LARGE_BUTTON, { "Buy a print": "Buy a print" }),
  write: (shop, text) => shop.run("text.set", { at: shop.locate(HOME, LARGE_BUTTON), text }),
};

const order: Edit = {
  start: "before",
  valueNow: (shop) => {
    const source = shop.read(HOME);

    return source.indexOf(PARAGRAPH) > source.indexOf(BUTTONS) ? "after" : "before";
  },
  write: (shop, place) =>
    shop.run("element.move", {
      at: shop.locate(HOME, PARAGRAPH),
      place,
      to: shop.locate(HOME, BUTTONS),
    }),
};

export const EDITS = { size, wide, colour, button, order };

export const writeHeadline = (shop: Playground, text: string) =>
  shop.run("text.set", { at: shop.locate(HOME, HEADLINE), text });

export const addPrintCard = (shop: Playground) =>
  shop.run("element.insert", {
    at: shop.locate(HOME, HEADLINE),
    tag: "PrintCard",
    place: "after",
    from: "src/parts/PrintCard.tsx",
  });
