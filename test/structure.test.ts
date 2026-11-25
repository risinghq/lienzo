import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { edit } from "../src/commands/file.ts";
import { history } from "../src/project/history.ts";
import type { Project } from "../src/project/project.ts";
import { positionOf, type Location } from "../src/source/location.ts";
import { duplicateElement, removeElement } from "../src/source/structure.ts";

// The location of the tag that starts with `snippet`.
function at(file: string, source: string, snippet: string): Location {
  const offset = source.indexOf(snippet);
  if (offset < 0) throw new Error(`no ${snippet} in ${file}`);

  return { file, ...positionOf(source, offset) };
}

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
