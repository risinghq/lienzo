import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { idOf } from "../src/project/address.ts";
import { loadProject, type Project } from "../src/project/project.ts";

const root = path.join(import.meta.dir, "..", ".tmp", `element-${process.pid}`);
let project: Project;

beforeAll(async () => {
  await mkdir(root, { recursive: true });
  await Bun.write(
    path.join(root, "Card.tsx"),
    `export const Card = (props) => <p {...props}>a</p>;\n`,
  );
  await Bun.write(path.join(root, "Card.vue"), `<template><p>a</p></template>\n`);
  await Bun.write(path.join(root, "Card.html"), `<p>a</p>\n`);
  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test.each([
  {
    name: "a spread may carry the classes, so they are unknown",
    at: "Card.tsx:1:32",
    result: { ok: true, changed: [], data: { tag: "p", classes: null, text: "a" } },
  },
  {
    name: "a Vue template element",
    at: "Card.vue:1:11",
    result: { ok: true, changed: [], data: { tag: "p", classes: "", text: "a" } },
  },
  {
    name: "a file no language reads is refused by its extension",
    at: "Card.html:1:1",
    result: { ok: false, reason: "no language reads .html files" },
  },
])("element.get: $name", async ({ at, result }) => {
  expect(await run(project, "element.get", { at })).toEqual(result);
});

test("element.where follows an id through a change of its file, until the element is gone", async () => {
  const file = path.join(root, "Moves.tsx");
  const source = `export const Moves = () => (\n  <ul>\n    <li>a</li>\n    <li>b</li>\n  </ul>\n);\n`;
  await Bun.write(file, source);
  const id = idOf(project, "Moves.tsx:4:5", source);
  const where = () => run(project, "element.where", { at: id });

  await Bun.write(file, source.replace("    <li>a</li>\n", ""));
  expect(await where()).toMatchObject({ data: { place: "Moves.tsx:3:5" } });
  await Bun.write(file, source.replace(/    <li>.*\n/g, ""));
  expect(await where()).toMatchObject({ data: { place: null } });
  await rm(file);
  expect(await where()).toMatchObject({ data: { place: null } });
});

// A bundler keeps what it built from a text, with the ids of that time.
test("an element has its id again when edits bring its text back", async () => {
  const file = path.join(root, "Again.tsx");
  const source = `export const Again = () => (\n  <ul>\n    <li>a</li>\n  </ul>\n);\n`;
  await Bun.write(file, source);
  const id = idOf(project, "Again.tsx:3:5", source);

  await run(project, "element.duplicate", { at: id });
  await run(project, "element.remove", { at: "Again.tsx:3:5" });

  expect(await Bun.file(file).text()).toBe(source);
  expect(idOf(project, "Again.tsx:3:5", source)).toBe(id);
});

test("an element does not move to another file", async () => {
  const move = { at: "Card.tsx:1:32", to: "Card.vue:1:11", place: "after" };

  expect(await run(project, "element.move", move)).toEqual({
    ok: false,
    reason: "an element moves within its file; Card.vue is another",
  });
});
