import { expect, test } from "bun:test";
import { patchClasses } from "../src/source/patch.ts";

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

test("rewrites only the literal it means", () => {
  const patch = set(3, 3);
  expect(patch).toEqual({ ok: true, code: source.replace(`"p-2 ñ"`, `"p-8"`) });
});

test("adds the attribute when the element has none", () => {
  const patch = set(6, 5);
  expect(patch).toEqual({
    ok: true,
    code: source.replace("<img />", `<img className="p-8" />`),
  });
});

test("removes the attribute when its list empties, so an added class removed gives back the source", () => {
  const at = { file: "Card.tsx", line: 6, column: 5 };
  const added = patchClasses(source, at, "className", () => "p-8");
  if (!added.ok) throw new Error(added.reason);

  expect(patchClasses(added.code, at, "className", () => "")).toEqual({
    ok: true,
    code: source,
  });
});

test("refuses a list that would break out of the quotes, whether it replaces or adds", () => {
  for (const [line, column] of [
    [3, 3],
    [6, 5],
  ] as const) {
    const patch = patchClasses(
      source,
      { file: "Card.tsx", line, column },
      "className",
      () => `a" b`,
    );
    expect(patch).toEqual({
      ok: false,
      reason: `"a" b" cannot be a class list`,
    });
  }
});

test.each([
  ["a computed class", 4, 5, "className of <h1> is computed, not a literal"],
  ["a spread that may carry the class", 5, 5, "<p> spreads props that may set className"],
  ["a location where no tag starts", 3, 4, "no element starts at 3:4; the file changed"],
] as const)("refuses %s", (_, line, column, reason) => {
  expect(set(line, column)).toEqual({ ok: false, reason });
});
