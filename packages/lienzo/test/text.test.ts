import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import type { Project } from "../src/project/project.ts";
import type { TextData } from "../src/protocol.ts";
import { formatLocation, positionOf } from "../src/source/location.ts";

const roots: string[] = [];
afterAll(() => Promise.all(roots.map((root) => rm(root, { recursive: true }))));

async function projectOf(files: Record<string, string>) {
  const root = await mkdtemp(path.join(tmpdir(), "lienzo-text-"));
  roots.push(root);
  for (const [file, code] of Object.entries(files)) await Bun.write(path.join(root, file), code);
  const project: Project = { root, name: "text", classAttribute: "className", tailwind: false };

  // The element whose tag starts with the snippet.
  const at = (file: string, snippet: string) =>
    formatLocation({ file, ...positionOf(files[file]!, files[file]!.indexOf(snippet)) });

  return {
    at,
    read: (file: string) => Bun.file(path.join(root, file)).text(),
    set: (at: string, from: string, text: string, place?: string) =>
      run(project, "text.set", { at, from, text, ...(place && { place }) }),
    pieces,
    get: async (at: string, shown: string[]) =>
      (await pieces(at, shown)).map(({ text, places }) => [text, places.length]),
  };

  async function pieces(at: string, shown: string[]) {
    const result = await run(project, "text.get", { at, shown: JSON.stringify(shown) });
    if (!result.ok) throw new Error(result.reason);

    return (result.data as TextData).pieces;
  }
}

// Each says "Hello" beside an element, and "Open" or "Closed" by a condition.
const holding = [
  {
    file: "A.tsx",
    source: `export const A = ({ ok }) => (\n  <p>\n    Hello <b>you</b>\n    {ok ? "Open" : 'Closed'}\n  </p>\n);\n`,
  },
  {
    file: "A.svelte",
    source: `<script>\n  let { ok } = $props();\n</script>\n\n<p>Hello <b>you</b> {ok ? "Open" : 'Closed'}</p>\n`,
  },
  {
    file: "A.vue",
    source: `<script setup>\nconst ok = true;\n</script>\n<template>\n  <p>Hello <b>you</b> {{ ok ? "Open" : 'Closed' }}</p>\n</template>\n`,
  },
  {
    file: "A.astro",
    source: `---\nconst ok = true;\n---\n<p>Hello <b>you</b> {ok ? "Open" : 'Closed'}</p>\n`,
  },
];

test.each(holding)(
  "replaces one piece of an element's text, in $file",
  async ({ file, source }) => {
    const { at, set, get, read } = await projectOf({ [file]: source });
    const p = at(file, "<p>");

    expect(await get(p, ["Hello ", "Open"])).toEqual([
      ["Hello", 1],
      ["Open", 1],
      ["Closed", 1],
    ]);

    expect(await set(p, "Hello", "Good day")).toMatchObject({ ok: true, changed: [file] });
    expect(await set(p, "Closed", "It's shut")).toMatchObject({ ok: true });
    expect(await read(file)).toBe(
      source.replace("Hello <b>", "Good day <b>").replace("'Closed'", String.raw`'It\'s shut'`),
    );
  },
);

const data = `const items = [{ title: "One" }, { title: "Two" }];`;
const listing = [
  {
    file: "L.tsx",
    source: `${data}\nexport const L = () => items.map((item) => <li>{item.title}</li>);\n`,
  },
  {
    file: "L.svelte",
    source: `<script>\n  ${data}\n</script>\n\n{#each items as item}<li>{item.title}</li>{/each}\n`,
  },
  {
    file: "L.vue",
    source: `<script setup>\n${data}\n</script>\n<template>\n  <li v-for="item in items">{{ item.title }}</li>\n</template>\n`,
  },
  {
    file: "L.astro",
    source: `---\n${data}\n---\n{items.map((item) => <li>{item.title}</li>)}\n`,
  },
];

test.each(listing)("text from data is replaced where it is stated, in $file", async (one) => {
  const { file, source } = one;
  const { at, set, read } = await projectOf({ [file]: source });
  const li = at(file, "<li");

  // The list is above the element, which moves to the right on no line here.
  expect(await set(li, "Two", "Second")).toMatchObject({ ok: true, changed: [file] });
  expect(await read(file)).toBe(source.replace(`"Two"`, `"Second"`));
});

const button = `export const Button = ({ label = "Go", children }) => (
  <button>
    <i>{label}</i>
    {children}
  </button>
);
`;

test("text a prop, a child, a list or a dictionary brings is found in other files", async () => {
  const page = `import { Button } from "./Button";
export const Page = ({ t, tags }) => (
  <main>
    <Button label="Save it">Now then</Button>
    <h1>{t("home.title")}</h1>
    {tags.map((tag) => <em>{tag}</em>)}
  </main>
);
`;
  const { at, set, read } = await projectOf({
    "src/Button.tsx": button,
    "src/Page.tsx": page,
    "src/tags.ts": "export const tags = [`new`, `old`];\n",
    "src/en.json": `{ "home": { "title": "Welcome home" } }\n`,
    "src/Page.test.tsx": `const label = "Save it";\n`,
  });

  const edits = [
    [at("src/Button.tsx", "<i>"), "Save it", "Keep it"],
    [at("src/Button.tsx", "<button>"), "Now then", "At once"],
    [at("src/Page.tsx", "<h1>"), "Welcome home", 'Say "hi"'],
    [at("src/Page.tsx", "<em>"), "old", "a `b` ${c}"],
  ] as const;
  const results = [];
  for (const edit of edits) results.push(await set(...edit));
  expect(results.filter(({ ok }) => !ok)).toEqual([]);

  expect(await read("src/Page.tsx")).toBe(
    page.replace("Save it", "Keep it").replace("Now then", "At once"),
  );
  expect(JSON.parse(await read("src/en.json"))).toEqual({ home: { title: 'Say "hi"' } });
  expect(await read("src/tags.ts")).toBe("export const tags = [`new`, `a \\`b\\` \\${c}`];\n");
});

test("text is left alone where its place is not certain", async () => {
  const card = `const a = { title: "Same" };
const b = { title: "Same" };
const other = "Alone";
export const Card = ({ item, n }) => <p>{item.title}</p>;
export const Twice = ({ ok }) => <b>{ok ? "Yes" : "Yes"}</b>;
`;
  const { at, set, get, read } = await projectOf({ "Card.tsx": card });
  const p = at("Card.tsx", "<p>");

  expect(await get(p, ["Same"])).toEqual([["Same", 2]]);
  expect(await set(p, "Same", "New")).toEqual({
    ok: false,
    reason: `"Same" is written in more than one place: Card.tsx:1:20, Card.tsx:2:20`,
  });
  expect(await set(p, "Alone", "New")).toEqual({
    ok: false,
    reason: `"Alone" is no text the source states for <p>`,
  });
  expect(await set(at("Card.tsx", "<b>"), "Yes", "New")).toMatchObject({ ok: false });
  expect(await read("Card.tsx")).toBe(card);
});

test("one of several places is picked by where it is", async () => {
  const data = `export const menu = { mobile: [{ label: "Docs" }] };
export const footer = [{ links: [{ label: "Docs" }] }];
`;
  const page = `import { footer } from "./data";
import { Link } from "./Link";
export const Footer = () => footer[0].links.map(({ label }) => <a>{label}</a>);
export const Nav = () => <Link label="Docs" />;
`;
  const { at, set, pieces, read } = await projectOf({
    "data.ts": data,
    "en.json": `{ "nav": { "label": "Docs" } }`,
    "Footer.tsx": page,
  });
  const a = at("Footer.tsx", "<a>");
  const footer = at("data.ts", `"Docs" }] }];`);

  const [piece] = await pieces(a, ["Docs"]);
  expect(piece?.places).toEqual([
    { at: footer, path: ["footer", "links", "label"], likely: true },
    { at: at("Footer.tsx", `"Docs"`), path: ["<Link>", "label"], likely: false },
    { at: at("data.ts", `"Docs"`), path: ["menu", "mobile", "label"], likely: false },
    { at: at("en.json", `"Docs"`), path: ["nav", "label"], likely: false },
  ]);

  expect(await set(a, "Docs", "Guides", "data.ts:1:1")).toMatchObject({
    ok: false,
    reason: expect.stringContaining(footer),
  });
  expect(await set(a, "Docs", "Guides", footer)).toMatchObject({ ok: true, changed: ["data.ts"] });
  expect(await read("data.ts")).toBe(data.replace(`"Docs" }] }];`, `"Guides" }] }];`));
});

test("the edit says where the element went when text before it changed", async () => {
  const source = `export const A = () => { const x = "Hi"; return <p>{x}</p>; };\n`;
  const { at, set } = await projectOf({ "A.tsx": source });

  expect(await set(at("A.tsx", "<p>"), "Hi", "Hello")).toMatchObject({
    data: { at: `A.tsx:1:${source.indexOf("<p>") + 1 + 3}` },
  });
});
