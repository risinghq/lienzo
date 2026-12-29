import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";

const root = path.resolve(import.meta.dir, "..", ".tmp", `paste-${process.pid}`);
let project: Project;

const FILES = {
  "tsconfig.json": `{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }`,
  "src/ui/button.tsx": `export const Button = () => <button>Go</button>;\n`,
  "src/ui/list.module.css": `.row { color: red }\n`,
  "src/Shell.tsx": `import { Page } from "./pages/Page";\nexport const Shell = () => <main><Page /></main>;\n`,
  "src/List.tsx": `import type { Item } from "./types";
import { Button } from "@/ui/button";
import * as icons from "./ui/icons";
import styles from "./ui/list.module.css";
export function Row({ id }: { id: string }) {
  return <li>{id}</li>;
}
const Mark = () => <hr />;
export { Mark as Line };
const secret = 1;
export function List({ items }: { items: Item[] }) {
  return (
    <main>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <b>{item.name}</b>
          </li>
        ))}
      </ul>
      <p className={styles.row}>
        <Button />
        <icons.Star />
      </p>
      <nav>{["a"].map((id) => <Row id={id} />)}</nav>
      <i>{secret}</i>
      <s><Mark /></s>
      <svg><path d="M0 0" /></svg>
      <pre>
        one
      </pre>
    </main>
  );
}
`,
  "src/Frame.tsx": `import { Shell } from "./Shell";
export const Frame = () => <em><Shell /></em>;
`,
  "src/ui/Card.vue": `<template><i /></template>\n`,
  "src/ui/Star.vue": `<template><i /></template>\n`,
  "src/List.vue": `<script setup lang="ts">
import Card from "./ui/Card.vue";
defineProps<{ title: string; items: string[] }>();
</script>

<template>
  <main>
    <section><Card /></section>
    <h1>{{ title }}</h1>
    <ul><li v-for="(item, index) in items" :key="index"><b>{{ item }}</b></li></ul>
    <p v-if="false">Yes</p>
    <p v-else>No</p>
  </main>
</template>
`,
  "src/ui/Card.svelte": `<i></i>\n`,
  "src/List.svelte": `<script lang="ts">
  import Card from "./ui/Card.svelte";
  let { items } = $props();
</script>

{#snippet row(name)}<u>{name}</u>{/snippet}
<main>
  <section><Card /></section>
  <ul>{#each items as item, index}<li><s>{index}</s><b>{item}</b></li>{/each}</ul>
  <p>{@render row("a")}</p>
</main>
`,
  "src/ui/Card.astro": `<i />\n`,
  "src/List.astro": `---
import Card from "./ui/Card.astro";
const { items } = Astro.props;
if (!items) return;
---

<main>
  <section><Card /></section>
  <ul>{items.map((item) => <li><b>{item}</b></li>)}</ul>
</main>
`,
};

// The location of the tag that starts the text, in the source.
function locate(file: string, source: string, text: string): string {
  const before = source.slice(0, source.indexOf(text));

  return `${file}:${before.split("\n").length}:${before.length - before.lastIndexOf("\n")}`;
}

type Case = { from: keyof typeof FILES; copy: string; to?: string; into: string; beside: string };

const PLACE = "after";

// Copies the element that starts with `copy` and pastes it after `beside`.
async function paste({ from, copy, to, into, beside }: Case, place = PLACE) {
  const file = to ?? `src/pages/Page${path.extname(from)}`;
  await Bun.write(path.join(root, file), into);

  const copied = await run(project, "element.code", { at: locate(from, FILES[from], copy) });
  if (!copied.ok) throw new Error(copied.reason);

  const at = locate(file, into, beside);
  const params = copied.data as { code: string; from: string };
  const result = await run(project, "element.paste", { at, place, ...params });
  const code = await Bun.file(path.join(root, file)).text();

  return { result, code };
}

beforeAll(async () => {
  for (const [file, text] of Object.entries(FILES)) await Bun.write(path.join(root, file), text);
  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

const PAGE = `export const Page = () => (
  <div>
    <p>Hi</p>
  </div>
);
`;

test.each<[string, Case, string]>([
  [
    "JSX with its imports, written for the new folder",
    { from: "src/List.tsx", copy: "<p className", into: PAGE, beside: "<p>Hi" },
    `import { Button } from "@/ui/button";
import * as icons from "../ui/icons";
import styles from "../ui/list.module.css";

export const Page = () => (
  <div>
    <p>Hi</p>
    <p className={styles.row}>
      <Button />
      <icons.Star />
    </p>
  </div>
);
`,
  ],
  [
    "JSX with a component the first file exports",
    { from: "src/List.tsx", copy: "<nav>", into: PAGE, beside: "<p>Hi" },
    `import { Row } from "@/List";

export const Page = () => (
  <div>
    <p>Hi</p>
    <nav>{["a"].map((id) => <Row id={id} />)}</nav>
  </div>
);
`,
  ],
  [
    "JSX with a component exported by another name",
    { from: "src/List.tsx", copy: "<s>", into: PAGE, beside: "<p>Hi" },
    `import { Line as Mark } from "@/List";\n\n${PAGE.replace("</p>", "</p>\n    <s><Mark /></s>")}`,
  ],
  [
    "a <pre> with its text as it was",
    { from: "src/List.tsx", copy: "<pre>", into: PAGE, beside: "<p>Hi" },
    PAGE.replace("</p>", "</p>\n    <pre>\n        one\n      </pre>"),
  ],
  [
    "Vue in a file with no script",
    {
      from: "src/List.vue",
      copy: "<section>",
      into: `<template>\n  <p>Hi</p>\n</template>\n`,
      beside: "<p>",
    },
    `<script setup lang="ts">
import Card from "../ui/Card.vue";
</script>

<template>
  <p>Hi</p>
  <section><Card /></section>
</template>
`,
  ],
  [
    "Svelte beside the imports it has",
    {
      from: "src/List.svelte",
      copy: "<section>",
      into: `<script>\n  import a from './a';\n</script>\n\n<p>{a}</p>\n`,
      beside: "<p>",
    },
    `<script>
  import a from './a';
  import Card from '../ui/Card.svelte';
</script>

<p>{a}</p>
<section><Card /></section>
`,
  ],
  [
    "Astro in a file with no frontmatter",
    { from: "src/List.astro", copy: "<section>", into: `<p>Hi</p>\n`, beside: "<p>" },
    `---
import Card from "../ui/Card.astro";
---

<p>Hi</p>
<section><Card /></section>
`,
  ],
  [
    "Astro with its frontmatter",
    {
      from: "src/List.astro",
      copy: "<section>",
      into: `---\nif (Astro.url) return;\n---\n<p>Hi</p>\n`,
      beside: "<p>",
    },
    `---
import Card from "../ui/Card.astro";

if (Astro.url) return;
---
<p>Hi</p>
<section><Card /></section>
`,
  ],
])("element.paste puts %s", async (_name, given, expected) => {
  const { result, code } = await paste(given);

  expect(result).toMatchObject({ ok: true });
  expect(code).toBe(expected);
});

test("element.paste selects the first of several elements and undoes nothing else", async () => {
  await Bun.write(path.join(root, "src/pages/Page.tsx"), PAGE);
  const at = locate("src/pages/Page.tsx", PAGE, "<div>");

  const result = await run(project, "element.paste", {
    at,
    place: "inside",
    code: "<b>1</b>\n<i>\n  2\n</i>",
  });

  expect(result).toMatchObject({ ok: true, data: { at: "src/pages/Page.tsx:4:5" } });
  expect(await Bun.file(path.join(root, "src/pages/Page.tsx")).text()).toBe(
    PAGE.replace("</p>", "</p>\n    <b>1</b>\n    <i>\n      2\n    </i>"),
  );
});

const ITEMS = `const items = [1];\nexport const Page = () => <div>{items.map((item) => <ol><p>Hi</p></ol>)}</div>;\n`;

test("element.paste takes a loop's name from the loop it goes in", async () => {
  const { result } = await paste({
    from: "src/List.tsx",
    copy: "<b>{item",
    into: ITEMS,
    beside: "<p>",
  });

  expect(result).toMatchObject({ ok: true });
});

const VUE = `<template>\n  <p>Hi</p>\n</template>\n`;

test.each<[string, Omit<Case, "into"> & { into?: string }, string]>([
  ["a loop's name", { from: "src/List.tsx", copy: "<b>{item", beside: "<p>Hi" }, "`item`"],
  ["a value of its file", { from: "src/List.tsx", copy: "<i>{sec", beside: "<p>Hi" }, "`secret`"],
  [
    "a component that draws the page",
    { from: "src/Frame.tsx", copy: "<em>", beside: "<p>Hi" },
    "Shell draws what src/pages/Page.tsx holds",
  ],
  ["a part of an <svg>", { from: "src/List.tsx", copy: "<path", beside: "<p>Hi" }, "<path> draws"],
  [
    "a name the page has for something else",
    {
      from: "src/List.tsx",
      copy: "<p className",
      into: `const styles = {};\n${PAGE}`,
      beside: "<p>Hi",
    },
    "already uses the name styles",
  ],
  ["a Vue prop", { from: "src/List.vue", copy: "<h1>", into: VUE, beside: "<p>" }, "`title`"],
  [
    "the item of a v-for",
    { from: "src/List.vue", copy: "<b>", into: VUE, beside: "<p>" },
    "`item`",
  ],
  ["a v-else", { from: "src/List.vue", copy: "<p v-else", into: VUE, beside: "<p>" }, "v-if"],
  [
    "the index of an {#each}",
    { from: "src/List.svelte", copy: "<s>", into: "<p></p>\n", beside: "<p>" },
    "`index`",
  ],
  [
    "a snippet",
    { from: "src/List.svelte", copy: "<p>", into: "<p></p>\n", beside: "<p>" },
    "`row`",
  ],
  [
    "an Astro callback's name",
    { from: "src/List.astro", copy: "<b>", into: "<p></p>\n", beside: "<p>" },
    "`item`",
  ],
  [
    "one framework's code in another's file",
    { from: "src/List.vue", copy: "<h1>", to: "src/Other.tsx", beside: "<p>Hi" },
    "src/Other.tsx cannot draw what src/List.vue holds",
  ],
])("element.paste refuses %s", async (_name, given, reason) => {
  const into = given.into ?? PAGE;
  const { result, code } = await paste({ ...given, into });

  expect(result).toMatchObject({ ok: false, reason: expect.stringContaining(reason) });
  expect(code).toBe(into);
});

test.each([
  ["half an element", "</div><div>"],
  ["text beside one", "Hi <b>1</b>"],
  ["nothing", " "],
])("element.paste refuses %s", async (_name, code) => {
  await Bun.write(path.join(root, "src/pages/Page.tsx"), PAGE);
  const at = locate("src/pages/Page.tsx", PAGE, "<p>Hi");

  const result = await run(project, "element.paste", { at, place: "after", code });

  expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("whole elements") });
});
