import { expect, test } from "bun:test";
import { keepVersion } from "../src/source/keep.ts";
import { positionOf } from "../src/source/location.ts";

const mark = (version: string) => `data-lienzo-variation="title" data-lienzo-version="${version}"`;

const versions = (indent: string) =>
  [
    `<h1 ${mark("original")} id="a">Ship faster</h1>`,
    `<h1 ${mark("short")} id="b" hidden>Ship</h1>`,
    `<h1 ${mark("long")} hidden id="c">Ship much faster</h1>`,
  ]
    .map((line) => `${indent}${line}\n`)
    .join("");

const files = [
  {
    file: "Top.tsx",
    wrap: (body: string) => `export const Top = () => (\n  <div>\n${body}  </div>\n);\n`,
  },
  { file: "Top.svelte", wrap: (body: string) => `<div>\n${body}</div>\n` },
  {
    file: "Top.vue",
    wrap: (body: string) => `<template>\n  <div>\n${body}  </div>\n</template>\n`,
  },
  { file: "Top.astro", wrap: (body: string) => `---\n---\n<div>\n${body}</div>\n` },
];

const at = (file: string, source: string, snippet: string) => ({
  file,
  ...positionOf(source, source.indexOf(snippet)),
});

test.each(files)("keeps one version as a plain element, in $file", ({ file, wrap }) => {
  const source = wrap(versions("    "));
  const from = at(file, source, `<h1 ${mark("short")}`);

  for (const [version, element] of [
    ["original", `<h1 id="a">Ship faster</h1>`],
    ["short", `<h1 id="b">Ship</h1>`],
    ["long", `<h1 id="c">Ship much faster</h1>`],
  ] as const) {
    const code = wrap(`    ${element}\n`);

    expect(keepVersion(source, from, version)).toMatchObject({
      ok: true,
      code,
      select: [code.indexOf("<h1")],
    });
  }
});

test("keeps what is the project's own: another variation, and `hidden` on the original", () => {
  const other = `<p data-lienzo-variation="text" data-lienzo-version="original">Text</p>`;
  const source = `<><h1 ${mark("original")} hidden>A</h1><h1 ${mark("short")} hidden>B</h1>${other}</>;\n`;

  expect(keepVersion(source, at("A.tsx", source, "<h1"), "original")).toMatchObject({
    code: `<><h1 hidden>A</h1>${other}</>;\n`,
  });
});

test("refuses a version the file does not have, and versions that are values in code", () => {
  const source = `ok ? <h1 ${mark("original")} /> : <h1 ${mark("short")} hidden />;\n`;
  const from = at("A.tsx", source, "<h1");

  expect(keepVersion(source, from, "none")).toMatchObject({
    reason: expect.stringContaining(`has no version "none" in A.tsx`),
  });
  expect(keepVersion(source, from, "short")).toMatchObject({
    reason: expect.stringContaining("is a value in code"),
  });
});
