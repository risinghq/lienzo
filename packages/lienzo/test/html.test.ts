import { expect, test } from "bun:test";
import { html } from "../src/source/html/html.ts";
import { mapStyles, stampPage } from "../src/source/html/page.ts";
import { insertElement } from "../src/source/insert.ts";
import { positionOf } from "../src/source/location.ts";
import { patchClasses, patchText } from "../src/source/patch.ts";
import { originOf } from "../src/source/rules.ts";
import { stamp } from "../src/source/stamp.ts";
import { duplicateElement, moveElement, removeElement } from "../src/source/structure.ts";

const file = "index.html";

const source = `<!doctype html>
<html>
<head>
  <title>Cards</title>
  <style>
    p { color: red; }
  </style>
</head>
<body class=page>
  <h1 id="title" class='big ñ'>Título</h1>
  <P id="upper">Old <b>tag</b></P>
  <img src="a.png" alt="1 > 0">
  <ul>
    <li id="rye">Rye
    <li id="wheat">Wheat
  </ul>
  <table id="table"><tr id="row"><td>1</td></tr></table>
  <table id="foster"><div>out</div></table>
  <p id="open"><i>a<p id="next">b</i>
  <svg viewBox="0 0 1 1"><path d="M0 0"/></svg>
  <template><em id="held">held</em></template>
  <noscript><u>off</u></noscript>
  <script>const card = "<section>";</script>
</body>
</html>
`;

// The location of the element whose source starts with `snippet`.
const at = (snippet: string) => {
  const offset = source.indexOf(snippet);
  if (offset < 0) throw new Error(`no ${snippet} in the source`);

  return { file, ...positionOf(source, offset) };
};

test("stamps each tag the page writes once, and none the parser adds", () => {
  const code = stamp(html, file, source)!.code;
  const stamped = [...code.matchAll(/<(\w+) data-lz="index\.html:(\d+):\d+"/g)].map(
    ([, name, line]) => `${name} ${line}`,
  );

  expect(stamped).toEqual([
    "html 2",
    "head 3",
    "title 4",
    "body 9",
    "h1 10",
    "P 11",
    "b 11",
    "img 12",
    "ul 13",
    "li 14",
    "li 15",
    "table 17",
    "tr 17",
    "td 17",
    "table 18",
    "div 18",
    "p 19",
    "i 19",
    "p 19",
    "svg 20",
    "path 20",
    "template 21",
    "em 21",
  ]);
  expect(code.replace(/ data-lz="[^"]*"/g, "")).toBe(source);
});

test.each([
  { name: "single quotes", snippet: "<h1", from: `class='big ñ'`, to: `class="big ñ x"` },
  { name: "no quotes", snippet: "<body", from: "class=page", to: `class="page x"` },
  { name: "no class", snippet: "<img", from: "<img", to: `<img class="x"` },
])("classes: a value in $name", ({ snippet, from, to }) => {
  const patch = patchClasses(source, at(snippet), "className", (list) => `${list} x`.trim());

  expect(patch).toEqual({ ok: true, code: source.replace(from, to) });
});

test.each([
  {
    name: "an element that holds only text",
    snippet: "<h1",
    patch: { ok: true, code: source.replace("Título", "New") },
  },
  {
    name: "an element that holds an element",
    snippet: "<P",
    patch: { ok: false, reason: "<P> holds elements or expressions, not only text" },
  },
  {
    name: "a table whose content the browser moves out",
    snippet: `<table id="foster"`,
    patch: { ok: false, reason: "<table> holds elements or expressions, not only text" },
  },
])("text: $name", ({ snippet, patch }) => {
  expect(patchText(source, at(snippet), "New")).toEqual(patch);
});

test("a page's elements are added, moved, copied and removed", () => {
  const code = (patch: { ok: boolean; code?: string }) => patch.code;
  const title = `  <h1 id="title" class='big ñ'>Título</h1>\n`;

  expect(code(insertElement(source, at("<img"), "hr", "before"))).toBe(
    source.replace("<img", "<hr />\n  <img"),
  );
  expect(code(moveElement(source, at("<h1"), { side: "after", to: at("<img") }))).toBe(
    source.replace(title, "").replace(`alt="1 > 0">\n`, `alt="1 > 0">\n${title}`),
  );
  expect(code(duplicateElement(source, at("<h1")))).toBe(source.replace(title, title + title));
  expect(code(removeElement(source, at("<h1")))).toBe(source.replace(title, ""));
  expect(removeElement(source, at("<body"))).toEqual({
    ok: false,
    reason: "a page has one <body>, in a fixed place",
  });
});

test("a rule of a style block leads back to its line of the page", () => {
  const page = mapStyles(file, "/site/index.html", source, stampPage(file, source));
  const css = /<style>([^]*?)<\/style>/.exec(page)![1]!;

  expect(originOf(css, [0], "p")).toEqual({
    ok: true,
    file: "/site/index.html",
    line: 6,
    column: 5,
  });
});

test.each([
  {
    name: "a mount element",
    body: `<div id="root"></div><script src="/a.js"></script>`,
    marked: false,
  },
  {
    name: "two mount elements",
    body: `<div id="app"></div><div id="modals"></div>`,
    marked: false,
  },
  { name: "a picture alone", body: `<img id="photo" src="a.png">`, marked: true },
  { name: "text in the mount element", body: `<div id="root">Hello</div>`, marked: true },
  { name: "nothing", body: "", marked: true },
])("a page with $name is marked: $marked", ({ body, marked }) => {
  const page = `<!doctype html><html><body>${body}</body></html>`;

  expect(stampPage(file, page) !== page).toBe(marked);
});
