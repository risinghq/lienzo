import { expect, test } from "bun:test";
import { positionOf } from "../src/source/location.ts";
import { patchProp } from "../src/source/prop.ts";

const cases = [
  { file: "A.tsx", source: `export const A = () => <a id="x">go</a>;\n`, tag: "<a " },
  { file: "A.svelte", source: `<a id="x">go</a>\n`, tag: "<a " },
  { file: "A.vue", source: `<template>\n  <a id="x">go</a>\n</template>\n`, tag: "<a " },
  { file: "A.astro", source: `---\n---\n<a id="x">go</a>\n`, tag: "<a " },
];

for (const { file, source, tag } of cases) {
  const at = { file, ...positionOf(source, source.indexOf(tag)) };

  test(`prop.set adds an attribute, then replaces it, in ${file}`, () => {
    const added = patchProp(source, at, "href", "/a");
    expect(added).toMatchObject({ ok: true });
    if (!added.ok) return;
    expect(added.code).toContain(`<a href="/a" id="x">`);

    const replaced = patchProp(added.code, at, "href", "/b");
    expect(replaced).toMatchObject({ ok: true });
    if (replaced.ok) expect(replaced.code).toContain(`<a href="/b" id="x">`);
  });
}

test("prop.set refuses a computed attribute, a spread and an unsafe value", () => {
  const source = `export const A = (p) => <><a href={p.url}>1</a><b {...p}>2</b><i>3</i></>;\n`;
  const at = (tag: string) => ({ file: "A.tsx", ...positionOf(source, source.indexOf(tag)) });

  expect(patchProp(source, at("<a "), "href", "/a")).toMatchObject({ ok: false });
  expect(patchProp(source, at("<b "), "title", "t")).toMatchObject({ ok: false });
  expect(patchProp(source, at("<i>"), "title", 'a"b')).toMatchObject({ ok: false });
  expect(patchProp(source, at("<i>"), "on click", "x")).toMatchObject({ ok: false });
});
