import { afterAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { history } from "../src/project/history.ts";
import { loadProject } from "../src/project/project.ts";

const tmp = path.join(import.meta.dir, "..", ".tmp", `styled-${process.pid}`);

afterAll(() => rm(tmp, { recursive: true, force: true }));

async function projectOf(name: string, files: Record<string, string>) {
  const root = path.join(tmp, name);
  await Promise.all(
    Object.entries(files).map(([file, text]) => Bun.write(path.join(root, file), text)),
  );

  const project = await loadProject(root);
  const past = history(project);
  const text = (file: string) => Bun.file(path.join(root, file)).text();

  return { project: { ...project, record: past.record }, past, text };
}

const style = JSON.stringify({ display: "flex", gap: "8px" });
const wrap = { tag: "div", style };

test("a new element takes its style as Tailwind classes in a project that has them", async () => {
  const { project, text } = await projectOf("tailwind", {
    "app.css": `@import "tailwindcss";\n`,
    "package.json": `{ "devDependencies": { "tailwindcss": "4" } }`,
    "Page.svelte": `<main>\n  <p>A</p>\n  <p>B</p>\n</main>\n`,
  });

  const both = { at: "Page.svelte:2:3", with: `["Page.svelte:3:3"]` };
  expect(await run(project, "element.wrap", { ...both, ...wrap })).toMatchObject({
    ok: true,
    data: { at: "Page.svelte:2:3" },
  });
  expect(await text("Page.svelte")).toBe(
    `<main>\n  <div class="flex gap-2">\n    <p>A</p>\n    <p>B</p>\n  </div>\n</main>\n`,
  );
  // The first one loads Tailwind, which takes seconds on a busy machine.
}, 20_000);

test("a new element takes its style from a new rule of the CSS module, as one step", async () => {
  const page = `import styles from "./page.module.css";\n\nexport const Page = () => (\n  <main>\n    <p>A</p>\n  </main>\n);\n`;
  const css = `.layout {\n  color: red;\n}\n`;
  const { project, past, text } = await projectOf("module", {
    "src/Page.tsx": page,
    "src/page.module.css": css,
  });

  expect(await run(project, "element.wrap", { at: "src/Page.tsx:5:5", ...wrap })).toMatchObject({
    ok: true,
    changed: ["src/page.module.css", "src/Page.tsx"],
    data: { at: "src/Page.tsx:5:5" },
  });
  expect(await text("src/Page.tsx")).toBe(
    page.replace(
      "    <p>A</p>",
      `    <div className={styles.layout2}>\n      <p>A</p>\n    </div>`,
    ),
  );
  expect(await text("src/page.module.css")).toBe(
    `${css}\n.layout2 {\n  display: flex;\n  gap: 8px;\n}\n`,
  );

  expect(await past.undo()).toMatchObject({ ok: true });
  expect(await text("src/Page.tsx")).toBe(page);
  expect(await text("src/page.module.css")).toBe(css);
});

test("a new element takes its style from its component's block, above it or below", async () => {
  const block = `<style scoped>\n.a {\n  color: red;\n}\n</style>\n`;
  const { project, text } = await projectOf("block", {
    "Card.vue": `${block}\n<template>\n  <p>A</p>\n</template>\n`,
  });

  expect(await run(project, "element.wrap", { at: "Card.vue:8:3", ...wrap })).toMatchObject({
    ok: true,
    data: { at: "Card.vue:13:3" },
  });
  expect(await text("Card.vue")).toBe(
    `<style scoped>\n.a {\n  color: red;\n}\n\n.layout {\n  display: flex;\n  gap: 8px;\n}\n</style>\n\n<template>\n  <div class="layout">\n    <p>A</p>\n  </div>\n</template>\n`,
  );
});

test("a refused style leaves every file as it was", async () => {
  const page = `export const Page = () => <p>A</p>;\n`;
  const { project, text } = await projectOf("plain", { "Page.tsx": page });

  expect(await run(project, "element.wrap", { at: "Page.tsx:1:27", ...wrap })).toEqual({
    ok: false,
    reason: "Page.tsx has no Tailwind, style block or CSS module to write the new style in",
  });
  expect(await text("Page.tsx")).toBe(page);
});
