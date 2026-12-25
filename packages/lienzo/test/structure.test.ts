import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { edit } from "../src/commands/file.ts";
import { history } from "../src/project/history.ts";
import type { Project } from "../src/project/project.ts";
import { languageOf } from "../src/source/language.ts";
import { formatLocation, positionOf, type Location } from "../src/source/location.ts";
import {
  duplicateElement,
  moveElement,
  placesOf,
  removeElement,
  type Place,
} from "../src/source/structure.ts";

// The location of the tag that starts with `snippet`.
function at(file: string, source: string, snippet: string): Location {
  const offset = source.indexOf(snippet);
  if (offset < 0) throw new Error(`no ${snippet} in ${file}`);

  return { file, ...positionOf(source, offset) };
}

const layout = `export const Layout = ({ children }) => (
  <html>
    <body>{children}</body>
  </html>
);
`;

const jsx = `export const List = ({ ok }) => (
  <ul>
    <li id="a">A</li>
    <li id="b">B</li> <li id="c">C</li>
    {ok && <b id="d" />}
  </ul>
);
`;

const svelte = `<ul>
  <li id="a">A</li>
  {#if ok}<li id="b">B</li>{/if}
</ul>
`;

const vue = `<template>
  <ul>
    <li id="a">A</li>
    <li v-if="ok" id="b">B</li>
    <li v-else id="c">C</li>
  </ul>
</template>
`;

const astro = `---
const ok = true;
---
<li id="a">A</li>
<li id="b">B</li>
`;

const files = [
  { file: "List.tsx", source: jsx },
  { file: "List.svelte", source: svelte },
  { file: "List.vue", source: vue },
  { file: "List.astro", source: astro },
];

const a = `<li id="a">A</li>`;

test.each(files)(
  "removes an element that fills its lines with them, in $file",
  ({ file, source }) => {
    const patch = removeElement(source, at(file, source, a));

    expect(patch).toEqual({
      ok: true,
      code: source.replace(new RegExp(`[ \\t]*${a}\\n`), ""),
      select: null,
    });
  },
);

test.each(files)("puts a copy on its own line and selects it, in $file", ({ file, source }) => {
  const patch = duplicateElement(source, at(file, source, a));
  if (!patch.ok) throw new Error(patch.reason);

  const indent = /([ \t]*)<li id="a">/.exec(source)![1];
  expect(patch.code).toBe(source.replace(a, `${a}\n${indent}${a}`));
  expect(patch.code.slice(patch.select!, patch.select! + a.length)).toBe(a);
  expect(patch.select).toBeGreaterThan(source.indexOf(a));
});

test("an element that shares its line is removed and copied alone", () => {
  const c = `<li id="c">C</li>`;
  const location = at("List.tsx", jsx, c);

  expect(removeElement(jsx, location)).toMatchObject({ code: jsx.replace(c, "") });
  expect(duplicateElement(jsx, location)).toMatchObject({ code: jsx.replace(c, c + c) });
});

test("a copy in a Svelte block stays in the block", () => {
  const b = `<li id="b">B</li>`;
  const patch = duplicateElement(svelte, at("List.svelte", svelte, b));

  expect(patch).toMatchObject({ code: svelte.replace(b, b + b) });
});

test.each([
  ["an element an expression holds", "List.tsx", jsx, `<b id="d"`, "<b> is a value in code"],
  ["the element a function returns", "List.tsx", jsx, "<ul>", "<ul> is a value in code"],
  ["a v-if branch", "List.vue", vue, `<li v-if`, "<li> is part of a v-if chain"],
  ["a v-else branch", "List.vue", vue, `<li v-else`, "<li> is part of a v-if chain"],
  ["the body of a layout", "layout.tsx", layout, "<body>", "a page has one <body>"],
])("refuses %s", (_name, file, source, snippet, reason) => {
  const location = at(file, source, snippet);

  for (const patch of [removeElement(source, location), duplicateElement(source, location)]) {
    expect(patch.ok).toBe(false);
    if (!patch.ok) expect(patch.reason).toStartWith(reason);
  }
});

test("undo selects the removed element again, and redo clears the selection", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "lienzo-structure-"));
  await writeFile(path.join(root, "List.tsx"), jsx);

  const project: Project = { root, name: "list", classAttribute: "className", tailwind: false };
  const past = history(project);
  const recording = { ...project, record: past.record };
  const where = "List.tsx:3:5";

  expect(await edit(recording, where, removeElement)).toEqual({
    ok: true,
    changed: ["List.tsx"],
    data: { at: null },
  });
  expect(await past.undo()).toMatchObject({ ok: true, data: { at: where } });
  expect(await past.redo()).toMatchObject({ ok: true, data: { at: null } });
});

test("duplicate gives the copy's location, which redo selects again", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "lienzo-structure-"));
  await writeFile(path.join(root, "List.tsx"), jsx);

  const project: Project = { root, name: "list", classAttribute: "className", tailwind: false };
  const past = history(project);
  const recording = { ...project, record: past.record };

  const copy = { ok: true, changed: ["List.tsx"], data: { at: "List.tsx:4:5" } };
  expect(await edit(recording, "List.tsx:3:5", duplicateElement)).toEqual(copy);
  expect(await past.undo()).toMatchObject({ data: { at: "List.tsx:3:5" } });
  expect(await past.redo()).toMatchObject({ data: copy.data });
});

// One list per language, its items in the order `ids` gives.
const lists = [
  {
    file: "Menu.tsx",
    of: (items: string) => `export const Menu = () => (\n  <ul>\n${items}  </ul>\n);\n`,
    indent: "    ",
  },
  { file: "Menu.svelte", of: (items: string) => `<ul>\n${items}</ul>\n`, indent: "  " },
  {
    file: "Menu.vue",
    of: (items: string) => `<template>\n  <ul>\n${items}  </ul>\n</template>\n`,
    indent: "    ",
  },
  { file: "Menu.astro", of: (items: string) => `---\n---\n${items}`, indent: "" },
];

function menu(list: (typeof lists)[number], ids: string): string {
  return list.of([...ids].map((id) => `${list.indent}<li id="${id}">${id}</li>\n`).join(""));
}

test.each(lists)("moves an item among its siblings and selects it, in $file", (list) => {
  const source = menu(list, "abc");
  const item = (id: string) => at(list.file, source, `<li id="${id}"`);
  const moves: [Location, Place, string, string][] = [
    [item("a"), { side: "later" }, "bac", "a"],
    [item("c"), { side: "earlier" }, "acb", "c"],
    [item("c"), { side: "before", to: item("a") }, "cab", "c"],
    [item("a"), { side: "after", to: item("c") }, "bca", "a"],
  ];

  for (const [location, place, order, moved] of moves) {
    const patch = moveElement(source, location, place);
    if (!patch.ok) throw new Error(patch.reason);

    expect(patch.code).toBe(menu(list, order));
    expect(patch.code.slice(patch.select!)).toStartWith(`<li id="${moved}"`);
  }
});

test("an inline element keeps the blank that parts it from its neighbour", () => {
  const b = at("List.tsx", jsx, `<li id="b"`);
  const c = at("List.tsx", jsx, `<li id="c"`);
  const swapped = jsx.replace(
    `<li id="b">B</li> <li id="c">C</li>`,
    `<li id="c">C</li> <li id="b">B</li>`,
  );

  expect(moveElement(jsx, b, { side: "later" })).toMatchObject({ code: swapped });
  expect(moveElement(jsx, c, { side: "earlier" })).toMatchObject({ code: swapped });
});

test("an inline element moved next to an item on its own lines gets a line too", () => {
  const patch = moveElement(jsx, at("List.tsx", jsx, `<li id="b"`), { side: "earlier" });

  expect(patch).toMatchObject({
    code: jsx.replace(
      `    <li id="a">A</li>\n    <li id="b">B</li> <li id="c">C</li>`,
      `    <li id="b">B</li>\n    <li id="a">A</li>\n    <li id="c">C</li>`,
    ),
  });
});

const uneven = (inner: string) => `<div>
  <section id="a">
${inner}
  </section>
    <section id="b">B</section>
</div>
`;

test("a moved element takes the indent of the lines it moves to", () => {
  const source = uneven("    A");
  const patch = moveElement(source, at("Card.svelte", source, `<section id="a"`), {
    side: "later",
  });

  expect(patch).toMatchObject({
    code: `<div>\n    <section id="b">B</section>\n    <section id="a">\n      A\n    </section>\n</div>\n`,
  });
});

test.each([
  ["a <pre> inside", uneven("    <pre>A</pre>"), "<section> holds a <pre>"],
  ["a template literal inside", uneven("    {`A`}"), "<section> holds a template literal"],
  ["a line indented less than its tag", uneven("A"), "<section> has a line indented less"],
])("a move to a new indent refuses %s", (_name, source, reason) => {
  const patch = moveElement(source, at("Card.svelte", source, `<section id="a"`), {
    side: "later",
  });

  expect(patch.ok).toBe(false);
  if (!patch.ok) expect(patch.reason).toStartWith(reason);
});

test("a move to the place the element holds changes nothing", () => {
  const source = menu(lists[1]!, "abc");
  const b = at("Menu.svelte", source, `<li id="b"`);
  const patch = moveElement(source, at("Menu.svelte", source, `<li id="a"`), {
    side: "before",
    to: b,
  });

  expect(patch).toEqual({ ok: true, code: source, select: source.indexOf(`<li id="a"`) });
});

const pages = [
  {
    file: "Page.tsx",
    of: (one: string, two: string) =>
      `const Page = ({ items, user, title }) => (\n  <main>\n    <header>${one}</header>\n    <footer id="end">${two}</footer>\n    {items.map((item) => (\n      <article key={item.id}>\n        <b id="row">{item.name}</b>\n      </article>\n    ))}\n    {user && (\n      <aside>\n        <i id="guarded">{user.name}</i>\n      </aside>\n    )}\n  </main>\n);\n`,
    title: "{title}",
  },
  {
    file: "Page.svelte",
    of: (one: string, two: string) =>
      `<main>\n  <header>${one}</header>\n  <footer id="end">${two}</footer>\n  {#each items as item}\n    <article>\n      <b id="row">{item.name}</b>\n    </article>\n  {/each}\n  {#if user}\n    <i id="guarded">{user.name}</i>\n  {/if}\n</main>\n`,
    title: "{title}",
  },
  {
    file: "Page.vue",
    of: (one: string, two: string) =>
      `<template>\n  <main>\n    <header>${one}</header>\n    <footer id="end">${two}</footer>\n    <article v-for="item in items" :key="item.id">\n      <b id="row">{{ item.name }}</b>\n    </article>\n    <aside v-if="user">\n      <i id="guarded">{{ user.name }}</i>\n    </aside>\n  </main>\n</template>\n`,
    title: "{{ title }}",
  },
  {
    file: "Page.astro",
    of: (one: string, two: string) =>
      `---\nconst { items, user, title } = Astro.props;\n---\n<main>\n  <header>${one}</header>\n  <footer id="end">${two}</footer>\n  {items.map((item) => (\n    <article>\n      <b id="row">{item.name}</b>\n    </article>\n  ))}\n  {user && (\n    <aside>\n      <i id="guarded">{user.name}</i>\n    </aside>\n  )}\n</main>\n`,
    title: "{title}",
  },
];

test.each(pages)(
  "moves an element into another parent, and out of a loop it does not use, in $file",
  (page) => {
    const heading = `<h1 id="t">${page.title}</h1>`;
    const source = page.of(heading, "");
    const end = at(page.file, source, `<footer id="end"`);
    const title = at(page.file, source, `<h1 id="t"`);
    const moved = moveElement(source, title, { side: "inside", to: end });

    expect(moved).toEqual({ ok: true, code: page.of("", heading), select: expect.any(Number) });
    if (moved.ok) expect(moved.code.slice(moved.select!)).toStartWith(heading);

    // Into the loop, which binds nothing the title uses, and back out.
    const row = at(page.file, source, `<b id="row"`);
    const looped = moveElement(source, title, { side: "after", to: row });
    if (!looped.ok) throw new Error(looped.reason);
    const back = moveElement(looped.code, at(page.file, looped.code, `<h1 id="t"`), {
      side: "inside",
      to: at(page.file, looped.code, "<header"),
    });
    if (!back.ok) throw new Error(back.reason);
    expect(back.code.replace(/\s+/g, "")).toBe(source.replace(/\s+/g, ""));
  },
);

test.each(pages)(
  "refuses to take an element from the loop or the condition it uses, in $file",
  (page) => {
    const source = page.of("", "");
    const to = at(page.file, source, `<footer id="end"`);

    for (const [snippet, name] of [
      [`<b id="row"`, "item"],
      [`<i id="guarded"`, "user"],
    ] as const) {
      const patch = moveElement(source, at(page.file, source, snippet), { side: "inside", to });

      expect(patch.ok).toBe(false);
      if (!patch.ok) expect(patch.reason).toContain(`uses \`${name}\``);
    }
  },
);

test.each(pages)("lists exactly the places a move takes, in $file", (page) => {
  const source = page.of(`<h1 id="t">${page.title}</h1>`, "");
  const all = languageOf(page.file);
  if (!all.ok) throw new Error(all.reason);
  const spots = all.language
    .elements(page.file, source)
    .map(({ start }) => ({ file: page.file, ...positionOf(source, start) }));

  for (const snippet of [`<h1 id="t"`, `<b id="row"`, `<i id="guarded"`]) {
    const from = at(page.file, source, snippet);
    const takes = (side: "before" | "inside") =>
      spots.filter(
        (to) =>
          formatLocation(to) !== formatLocation(from) && moveElement(source, from, { side, to }).ok,
      );

    expect(placesOf(source, from)).toEqual({
      ok: true,
      beside: takes("before"),
      inside: takes("inside"),
    });
  }
});

test("an element that moves into an empty one gets lines of its own", () => {
  const source = `<div>\n  <p>A</p>\n  <section></section>\n</div>\n`;
  const patch = moveElement(source, at("Card.svelte", source, "<p>"), {
    side: "inside",
    to: at("Card.svelte", source, "<section>"),
  });

  expect(patch).toMatchObject({
    code: `<div>\n  <section>\n    <p>A</p>\n  </section>\n</div>\n`,
  });
});

const drawing = `<div><p><b>A</b></p><svg><path d="" /></svg><Card>B</Card><hr /></div>`;

test.each([
  ["into itself", "<p>", "<b>", "cannot move into itself"],
  ["into an <svg>", "<p>", "<svg>", "into or out of an <svg>"],
  ["out of its <svg>", "<path", "<p>", "into or out of an <svg>"],
  ["into a component", "<p>", "<Card>", "is a component"],
  ["into a void element", "<p>", "<hr", "has no closing tag"],
])("refuses to move an element %s", (_name, from, to, reason) => {
  const patch = moveElement(drawing, at("Card.svelte", drawing, from), {
    side: "inside",
    to: at("Card.svelte", drawing, to),
  });

  expect(patch.ok).toBe(false);
  if (!patch.ok) expect(patch.reason).toContain(reason);
});

const otherFile = { file: "Other.tsx", line: 3, column: 5 };

test.each([
  [
    "the first item earlier",
    "List.svelte",
    svelte,
    `<li id="a"`,
    { side: "earlier" },
    "is already the first",
  ],
  ["the last item later", "List.tsx", jsx, `<li id="c"`, { side: "later" }, "is already the last"],
  [
    "an item past a v-if chain",
    "List.vue",
    vue,
    `<li id="a"`,
    { side: "later" },
    "<li> is part of a v-if chain",
  ],
  [
    "an item to another file",
    "List.tsx",
    jsx,
    `<li id="a"`,
    { side: "after", to: otherFile },
    "<li> moves within its file",
  ],
] as [string, string, string, string, Place, string][])(
  "refuses to move %s",
  (_name, file, source, snippet, place, reason) => {
    const patch = moveElement(source, at(file, source, snippet), place);

    expect(patch.ok).toBe(false);
    if (!patch.ok) expect(patch.reason).toContain(reason);
  },
);
