import { expect, test } from "bun:test";
import { insertElement, wrapElements } from "../src/source/insert.ts";
import { tagAt } from "../src/source/language.ts";
import { positionOf, type Location } from "../src/source/location.ts";

function at(file: string, source: string, snippet: string): Location {
  const offset = source.indexOf(snippet);
  if (offset < 0) throw new Error(`no ${snippet} in ${file}`);

  return { file, ...positionOf(source, offset) };
}

// A list in each language, its items at `indent` and the list's at `outer`.
const lists = [
  {
    file: "Menu.tsx",
    source: `export const Menu = () => (\n  <ul>\n    <li id="a">A</li>\n  </ul>\n);\n`,
    outer: "  ",
    indent: "    ",
  },
  {
    file: "Menu.svelte",
    source: `<ul>\n  <li id="a">A</li>\n</ul>\n`,
    outer: "",
    indent: "  ",
  },
  {
    file: "Menu.vue",
    source: `<template>\n  <ul>\n    <li id="a">A</li>\n  </ul>\n</template>\n`,
    outer: "  ",
    indent: "    ",
  },
  {
    file: "Menu.astro",
    source: `---\n---\n<ul>\n  <li id="a">A</li>\n</ul>\n`,
    outer: "",
    indent: "  ",
  },
];

const a = `<li id="a">A</li>`;

// The source after the edit, read at the location the edit selects.
function selected(file: string, code: string, [select]: number[]) {
  const tag = tagAt(code, { file, ...positionOf(code, select!) });
  if (!tag.ok) throw new Error(tag.reason);

  return tag.name;
}

test.each(lists)("wraps an element on its lines one indent in, in $file", (list) => {
  const { file, source, indent } = list;
  const patch = wrapElements(source, [at(file, source, a)], "ul");
  if (!patch.ok) throw new Error(patch.reason);

  const unit = indent.slice(list.outer.length);
  expect(patch.code).toBe(source.replace(a, `<ul>\n${indent}${unit}${a}\n${indent}</ul>`));
  expect(selected(file, patch.code, patch.select!)).toBe("ul");
});

test.each(lists)("inserts an empty element after, before and inside, in $file", (list) => {
  const { file, source, indent, outer } = list;
  const item = at(file, source, a);
  const parent = at(file, source, "<ul>");

  const spots = [
    [insertElement(source, item, "li", "after"), source.replace(a, `${a}\n${indent}<li></li>`)],
    [insertElement(source, item, "li", "before"), source.replace(a, `<li></li>\n${indent}${a}`)],
    [
      insertElement(source, parent, "li", "inside"),
      source.replace(`${a}\n`, `${a}\n${indent}<li></li>\n`),
    ],
  ] as const;

  for (const [patch, code] of spots) {
    if (!patch.ok) throw new Error(patch.reason);

    expect(patch.code).toBe(code);
    expect(selected(file, patch.code, patch.select!)).toBe("li");
    expect(patch.code).toContain(`${outer}</ul>`);
  }
});

test("several elements go in one new element, where the first stands", () => {
  const source = `<div>\n  <h1>A</h1>\n  <hr />\n  <section>\n    <p>B</p>\n  </section>\n</div>\n`;
  const chosen = ["<p>", "<h1>"].map((tag) => at("Page.svelte", source, tag));

  expect(wrapElements(source, chosen, "header", ` class="row"`)).toMatchObject({
    code: `<div>\n  <header class="row">\n    <h1>A</h1>\n    <p>B</p>\n  </header>\n  <hr />\n  <section>\n  </section>\n</div>\n`,
  });
});

test("an element that shares its line is wrapped and joined on that line", () => {
  const source = `<p>Hi <b id="b">you</b> there</p>\n`;
  const location = at("Note.svelte", source, "<b");

  expect(wrapElements(source, [location], "span")).toMatchObject({
    code: `<p>Hi <span><b id="b">you</b></span> there</p>\n`,
  });
  expect(insertElement(source, location, "i", "after")).toMatchObject({
    code: `<p>Hi <b id="b">you</b><i></i> there</p>\n`,
  });
  expect(insertElement(source, location, "i", "inside")).toMatchObject({
    code: `<p>Hi <b id="b">you<i></i></b> there</p>\n`,
  });
});

test("a void tag is written closed, and an empty one can take text", () => {
  const source = `<div>\n  <p id="a">A</p>\n</div>\n`;
  const location = at("Card.svelte", source, "<p");

  expect(insertElement(source, location, "hr", "after")).toMatchObject({
    code: `<div>\n  <p id="a">A</p>\n  <hr />\n</div>\n`,
  });

  const patch = insertElement(source, location, "p", "after");
  if (!patch.ok) throw new Error(patch.reason);
  const tag = tagAt(patch.code, {
    file: "Card.svelte",
    ...positionOf(patch.code, patch.select![0]!),
  });
  expect(tag.ok && tag.text.ok && tag.text.value).toBe("");
});

test("an element whose text a new indent would change is wrapped on its lines", () => {
  const source = `<div>\n  <section id="s">\n    <pre>a\n  b</pre>\n  </section>\n</div>\n`;
  const section = source.slice(source.indexOf("<section"), source.indexOf("</div>") - 1);
  const patch = wrapElements(source, [at("Code.svelte", source, "<section")], "div");

  expect(patch).toMatchObject({ code: source.replace(section, `<div>${section}</div>`) });
});

test("an SVG is wrapped in HTML, which is outside it", () => {
  const source = `<div>\n  <svg id="s">\n    <path d="M0 0" />\n  </svg>\n</div>\n`;
  const svg = source.slice(source.indexOf("<svg"), source.indexOf("</div>") - 1);
  const shifted = svg.replaceAll("\n", "\n  ");

  expect(wrapElements(source, [at("Icon.svelte", source, "<svg")], "span")).toMatchObject({
    code: source.replace(svg, `<span>\n    ${shifted}\n  </span>`),
  });
});

test("a file with no indent gets the tags on the element's lines", () => {
  const source = `<p id="a">A</p>\n`;

  expect(wrapElements(source, [at("Flat.svelte", source, "<p")], "div")).toMatchObject({
    code: `<div><p id="a">A</p></div>\n`,
  });
});

const jsx = `export const List = ({ ok }) => (
  <ul>
    {ok && <b id="d" />}
    <Card id="c" />
    <svg id="s">
      <path d="M0 0" />
    </svg>
  </ul>
);
`;

const vue = `<template>
  <ul>
    <li v-if="ok" id="b">B</li>
  </ul>
</template>
`;

test.each([
  [
    "a tag that is not HTML",
    "List.tsx",
    jsx,
    `<Card`,
    "Card",
    "after",
    `"Card" is not an HTML tag`,
  ],
  [
    "a tag the page does not draw",
    "List.tsx",
    jsx,
    `<Card`,
    "script",
    "after",
    `"script" is not an HTML tag`,
  ],
  [
    "an HTML tag in an SVG",
    "List.tsx",
    jsx,
    `<svg`,
    "div",
    "inside",
    "the new tag would be in an <svg>",
  ],
  [
    "an HTML tag beside an SVG child",
    "List.tsx",
    jsx,
    `<path`,
    "div",
    "after",
    "the new tag would be in an <svg>",
  ],
  ["a child of a component", "List.tsx", jsx, `<Card`, "p", "inside", "<Card> is a component"],
  [
    "a child of a tag with no closing tag",
    "List.tsx",
    jsx,
    `<b id`,
    "i",
    "inside",
    "<b> has no closing tag",
  ],
  [
    "a sibling of a value in code",
    "List.tsx",
    jsx,
    `<b id`,
    "i",
    "after",
    "<b> is a value in code",
  ],
  [
    "a sibling in a v-if chain",
    "List.vue",
    vue,
    `<li v-if`,
    "li",
    "before",
    "<li> is part of a v-if chain",
  ],
] as const)("insert refuses %s", (_name, file, source, snippet, tag, spot, reason) => {
  const patch = insertElement(source, at(file, source, snippet), tag, spot);

  expect(patch.ok).toBe(false);
  if (!patch.ok) expect(patch.reason).toStartWith(reason);
});

test.each([
  ["into a void tag", "List.tsx", jsx, `<Card`, "hr", "<hr> has no content"],
  ["a value in code", "List.tsx", jsx, `<b id`, "span", "<b> is a value in code"],
  ["a v-if branch", "List.vue", vue, `<li v-if`, "div", "<li> is part of a v-if chain"],
  [
    "a list item in a <div>",
    "List.svelte",
    `<ul>\n  <li>A</li>\n</ul>\n`,
    `<li`,
    "div",
    "an <li> stands in a <ul>",
  ],
  ["into a tag that is not HTML", "List.tsx", jsx, `<Card`, "Box", `"Box" is not an HTML tag`],
])("wrap refuses %s", (_name, file, source, snippet, tag, reason) => {
  const patch = wrapElements(source, [at(file, source, snippet)], tag);

  expect(patch.ok).toBe(false);
  if (!patch.ok) expect(patch.reason).toStartWith(reason);
});
