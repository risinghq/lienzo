import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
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
  await Bun.write(path.join(root, "Card.astro"), `<p>a</p>\n`);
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
    at: "Card.astro:1:1",
    result: { ok: false, reason: "no language reads .astro files" },
  },
])("element.get: $name", async ({ at, result }) => {
  expect(await run(project, "element.get", { at })).toEqual(result);
});
