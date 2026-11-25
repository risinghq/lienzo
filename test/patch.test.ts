import { expect, test } from "bun:test";
import { patchClasses } from "../src/source/patch.ts";
import { stamp } from "../src/source/stamp.ts";

const source = `const tone = "x";
export const Card = (props) => (
  <section className="p-2 ñ">
    <h1 className={tone}>Título</h1>
    <p {...props}>a</p>
    <img />
    <Other className="p-1" />
  </section>
);
`;

const set = (line: number, column: number) =>
  patchClasses(source, { file: "Card.tsx", line, column }, "className", () => "p-8");

test("stamps DOM elements and leaves components alone", () => {
  const code = stamp("Card.tsx", source)!.code;
  expect(code).toContain(`<section data-lz="Card.tsx:3:3" className="p-2 ñ">`);
  expect(code).toContain(`<h1 data-lz="Card.tsx:4:5" className={tone}>`);
  expect(code).toContain(`<img data-lz="Card.tsx:6:5" />`);
  expect(code).toContain(`<Other className="p-1" />`);
});

test("rewrites only the literal it means", () => {
  const patch = set(3, 3);
  expect(patch).toEqual({ ok: true, code: source.replace(`"p-2 ñ"`, `"p-8"`) });
});

test("adds the attribute when the element has none", () => {
  const patch = set(6, 5);
  expect(patch).toEqual({ ok: true, code: source.replace("<img />", `<img className="p-8" />`) });
});

test("refuses a computed class", () => {
  expect(set(4, 5)).toEqual({ ok: false, reason: "className of <h1> is computed, not a literal" });
});

test("refuses when a spread may carry the class", () => {
  expect(set(5, 5)).toEqual({ ok: false, reason: "<p> spreads props that may set className" });
});

test("refuses a location where no tag starts", () => {
  expect(set(3, 4).ok).toBe(false);
});
