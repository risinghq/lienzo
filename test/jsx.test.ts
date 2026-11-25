import { expect, test } from "bun:test";
import { jsx } from "../src/source/jsx/jsx.ts";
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

test("stamps DOM elements and leaves components alone", () => {
  const code = stamp(jsx, "Card.tsx", source)!.code;
  expect(code).toContain(`<section data-lz="Card.tsx:3:3" className="p-2 ñ">`);
  expect(code).toContain(`<h1 data-lz="Card.tsx:4:5" className={tone}>`);
  expect(code).toContain(`<img data-lz="Card.tsx:6:5" />`);
  expect(code).toContain(`<Other className="p-1" />`);
});
