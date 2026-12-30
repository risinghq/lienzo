import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";

const PAGE = `export const Page = ({ open }) => (
  <main id="top" className="page">
    <h1 className="title large">Hi</h1>
    <p className={open ? "on" : "off"}>Text</p>
  </main>
);
`;
const main = "src/Page.tsx:2:3";
const title = "src/Page.tsx:3:5";
const computed = "src/Page.tsx:4:5";

let root: string;
let project: Project;

const write = (name: string, source: string) => Bun.write(path.join(root, "src", name), source);
const text = (name: string) => Bun.file(path.join(root, "src", name)).text();

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "lienzo-plain-"));
  await Bun.write(path.join(root, "package.json"), "{}");
  await write("Page.tsx", PAGE);
  project = await loadProject(root);
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function selectorFor(at: string, css: string) {
  await write("site.css", css);
  const result = await run(project, "style.get", { at });

  return result.ok ? (result.data as { selector: string }).selector : result.reason;
}

test("style.get finds the rule of a plain stylesheet that styles the element most", async () => {
  const cases: [name: string, at: string, css: string, selector: string][] = [
    ["a class over a tag", title, ".title { top: 0 } h1 { top: 0 }", ".title"],
    ["the later of two equals", title, ".large { top: 0 } .title { top: 0 }", ".title"],
    ["two classes over one", title, ".title.large { top: 0 } .title { top: 0 }", ".title.large"],
    ["an id over classes", main, "#top { top: 0 } .page { top: 0 }", "#top"],
    ["one of a list", title, "h2, .title { top: 0 } h1 { top: 0 }", "h2, .title"],
    ["an ancestor", title, ".page h1 { top: 0 } .title { top: 0 }", ".page h1"],
    ["a parent", title, "main > .title { top: 0 } .title { top: 0 }", "main > .title"],
    ["not another's child", title, ".aside h1 { top: 0 } h1 { top: 0 }", "h1"],
    ["not a state", title, ".title:hover { top: 0 } h1 { top: 0 }", "h1"],
    ["not a sibling", title, "main + h1 { top: 0 } h1 { top: 0 }", "h1"],
    ["not one screen's", title, "@media (width > 9px) { .title { top: 0 } } h1 { top: 0 }", "h1"],
  ];

  for (const [name, at, css, selector] of cases) {
    expect([name, await selectorFor(at, css)]).toEqual([name, selector]);
  }
});

test("style.set writes that rule and says which it was", async () => {
  await write("site.css", ".title {\n  color: red;\n}\n");
  const set = (params: Record<string, string>) =>
    run(project, "style.set", { at: title, property: "color", value: "blue", ...params });

  expect(await set({})).toEqual({
    ok: true,
    changed: ["src/site.css"],
    data: { file: "src/site.css", selector: ".title" },
  });
  expect(await text("site.css")).toBe(".title {\n  color: blue;\n}\n");
  expect((await set({ variant: "md" })).ok).toBe(false);
});

test("a component's own style block comes before a shared stylesheet", async () => {
  await write(
    "Card.vue",
    `<template><p class="card">Hi</p></template>\n<style scoped>\n.card { top: 0 }\n</style>\n`,
  );
  await write("site.css", ".card { top: 1px }");

  const result = await run(project, "style.get", { at: "src/Card.vue:1:11" });
  expect(result).toMatchObject({ ok: true, data: { file: "src/Card.vue", selector: ".card" } });
});

test("two files that tie, computed classes and an element no rule meets are refused", async () => {
  await write("other.css", ".title { top: 0 }");
  expect(await selectorFor(title, ".large { top: 0 }")).toContain("name one with rule.set");

  expect(await selectorFor(computed, ".on { top: 0 }")).not.toBe(".on");
  expect(await selectorFor(main, ".title { top: 0 }")).toContain("no rule of the project");
});
