import { describe, expect, test } from "bun:test";
import { keysAfter, type Reading, type Trace } from "../src/source/identity.ts";
import { languageOf } from "../src/source/language.ts";

const FILE = "page.astro";

function readingOf(source: string): Reading {
  const found = languageOf(FILE);
  if (!found.ok) throw new Error(found.reason);

  return { source, elements: found.language.elements(FILE, source) };
}

// The elements of each text by the names a case gives them: `keys` names those
// of the old text in source order, and a new element shows as `+`.
function follow(before: string, names: string, after: string, traces?: Trace[]): string {
  const keys = names.split(" ");
  const next = keysAfter({ ...readingOf(before), keys }, readingOf(after), traces);

  return next.map((key) => (keys.includes(key) ? key : "+")).join(" ");
}

describe("an element keeps its key", () => {
  const cases: [name: string, before: string, names: string, after: string, keys: string][] = [
    ["when text above it moves it", "<p>a</p><b>x</b>", "p b", "\n\n<p>a</p>\n<b>x</b>", "p b"],
    ["when its text changes", "<p>a</p><p>b</p>", "1 2", "<p>a</p><p>new</p>", "1 2"],
    ["when its tag changes", "<div><h1>a</h1></div>", "d h", "<div><h2>a</h2></div>", "d h"],
    ["when it goes into a new one", "<p>a</p>", "p", "<div><p>a</p></div>", "+ p"],
    [
      "when it loses the one around it",
      "<main><div><p>a</p></div></main>",
      "m d p",
      "<main><p>a</p></main>",
      "m p",
    ],
    ["when a sibling goes", "<i>a</i><i>b</i><i>c</i>", "1 2 3", "<i>a</i><i>c</i>", "1 3"],
    ["when siblings change places", "<i>a</i><b>b</b>", "1 2", "<b>b</b><i>a</i>", "2 1"],
    [
      "when a formatter breaks its lines",
      '<div class="a" id="b"><p>x</p></div>',
      "d p",
      '<div\n  class="a"\n  id="b"\n>\n  <p>x</p>\n</div>',
      "d p",
    ],
    [
      "when it moves to another parent and changes inside",
      '<nav><a href="/x">a</a></nav><main></main>',
      "n a m",
      '<nav></nav><main><a href="/x">b</a></main>',
      "n m a",
    ],
    [
      "when two places change at once",
      "<ul><li>a</li><li>b</li><li>c</li></ul>",
      "u 1 2 3",
      "<ul><li>A</li><li>b</li><li>C</li></ul>",
      "u 1 2 3",
    ],
  ];

  test.each(cases)("%s", (_, before, names, after, keys) => {
    expect(follow(before, names, after)).toBe(keys);
  });
});

// Equal siblings: only the edit knows which one it acted on.
describe("an edit says which of equal siblings it acted on", () => {
  const three = "<i>x</i><i>x</i><i>x</i>";
  const four = three + "<i>x</i>";
  const two = "<i>x</i><i>x</i>";
  const mixed = "<i>x</i><b>y</b><i>x</i><i>x</i>";

  const cases: [
    name: string,
    before: string,
    names: string,
    after: string,
    traces: Trace[],
    keys: string,
  ][] = [
    ["the copy of the first", three, "1 2 3", four, [{ to: 8 }], "1 + 2 3"],
    ["the copy of the last", three, "1 2 3", four, [{ to: 24 }], "1 2 3 +"],
    ["the first one removed", three, "1 2 3", two, [{ from: 0 }], "2 3"],
    ["the last one removed", three, "1 2 3", two, [{ from: 16 }], "1 2"],
    ["two of them removed", three, "1 2 3", "<i>x</i>", [{ from: 0 }, { from: 16 }], "2"],
    [
      "two of them put in a new element",
      three,
      "1 2 3",
      "<i>x</i><p><i>x</i><i>x</i></p>",
      [{ to: 8 }, { from: 0, to: 11 }, { from: 16, to: 19 }],
      "2 + 1 3",
    ],
    [
      "the first one moved to the end",
      mixed,
      "1 y 2 3",
      "<b>y</b><i>x</i><i>x</i><i>x</i>",
      [{ from: 0, to: 24 }],
      "y 2 3 1",
    ],
    [
      "a copy, with text added at the top",
      two,
      "1 2",
      `<!-- a --> ${three}`,
      [{ to: 19 }],
      "1 + 2",
    ],
  ];

  test.each(cases)("%s", (_, before, names, after, traces, keys) => {
    expect(follow(before, names, after, traces)).toBe(keys);
  });
});

test("two processes give a new element the same key, and no key twice", () => {
  const first = readingOf("<p>a</p><p>b</p>");
  const keys = keysAfter(undefined, first);

  expect(keysAfter(undefined, first)).toEqual(keys);
  expect(new Set(keys).size).toBe(2);
});
