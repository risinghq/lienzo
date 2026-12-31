import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";
import type { Result } from "../src/protocol.ts";
import { moduleClass } from "../src/source/modules.ts";
import { patchRule, ruleOf } from "../src/source/rules.ts";

const page = `import styles from "./card.module.css";
import plain from "./card.css";
import { named } from "./card.module.css";
import aliased from "@/card.module.css";

export const Card = () => (
  <section className={styles.card}>
    <h2 className={styles["card-title"]}>a</h2>
    <p className={cn(styles.card)}>b</p>
    <p className={\`\${styles.card}\`}>c</p>
    <p className={\`\${styles.card} \${styles.wide}\`}>d</p>
    <p className="card">e</p>
    <p className={plain.card}>f</p>
    <p className={named.card}>g</p>
    <p className={aliased.card}>h</p>
    <p className={local.card}>i</p>
    <p>j</p>
    <p className={styles["a.b"]}>k</p>
  </section>
);
`;

const resolve = (line: number) => {
  const column = page.split("\n")[line - 1]!.indexOf("<") + 1;

  return moduleClass(page, { file: "src/Card.tsx", line, column }, "className");
};

test("a class attribute resolves to the rule of its CSS module", () => {
  expect(resolve(7)).toEqual({ ok: true, file: "src/card.module.css", selector: ".card" });
  expect(resolve(8)).toEqual({ ok: true, file: "src/card.module.css", selector: ".card-title" });
});

test("a class attribute that names no one module class is refused", () => {
  const cases: [string, number, string][] = [
    ["a call", 9, "className of <p> is not one CSS module class like {styles.card}"],
    ["a template", 10, "className of <p> is not one CSS module class like {styles.card}"],
    ["two classes", 11, "className of <p> is not one CSS module class like {styles.card}"],
    ["a literal", 12, "className of <p> is not one CSS module class like {styles.card}"],
    ["a plain stylesheet", 13, `plain comes from "./card.css", not a .module.css`],
    ["a named import", 14, "named is not a default import"],
    ["an alias", 15, `"@/card.module.css" is not a path relative to src/Card.tsx`],
    ["no import", 16, "local is not a default import"],
    ["no attribute", 17, "<p> has no className"],
    ["a class that needs escaping", 18, `"a.b" is not a class name a selector can state as is`],
  ];

  for (const [name, line, reason] of cases) {
    expect({ name, result: resolve(line) }).toEqual({ name, result: { ok: false, reason } });
  }
});

const sheet = `.card {
  padding: 4px;
  color: #0f172a;
}

.card:hover {
  color: red;
}

@media (min-width: 40rem) {
  .card {
    padding: 8px;
  }
}

.wide, .card {
  width: 100%;
}

.tight { margin: 0 }

.empty {}

.loud { color: red !important; }

.twice {
  margin: 0;
  margin: 1px;
}

.twice {
  margin: 2px;
}

.once {
  margin: 0;
  margin: 1px;
}
`;

test("reads the declarations of the one plain rule, in order", () => {
  expect(ruleOf("card.module.css", sheet, ".card")).toEqual({
    ok: true,
    line: 1,
    declarations: [
      { property: "padding", value: "4px" },
      { property: "color", value: "#0f172a" },
    ],
  });
  expect(ruleOf("card.module.css", sheet, ".loud")).toEqual({
    ok: true,
    line: 24,
    declarations: [{ property: "color", value: "red !important" }],
  });
});

test("names a rule by its whole selector list, spaced as the browser writes it", () => {
  expect(ruleOf("card.module.css", sheet, ".wide,\n  .card")).toEqual({
    ok: true,
    line: 16,
    declarations: [{ property: "width", value: "100%" }],
  });
  expect(ruleOf("card.module.css", sheet, ".wide .card")).toEqual({
    ok: false,
    reason: "card.module.css has no rule .wide .card",
  });
});

const set = (selector: string, property: string, value: string) =>
  patchRule("card.module.css", sheet, selector, property, value);

test("overwrites the value of a property the rule declares, and no other byte", () => {
  const cases: [string, Parameters<typeof set>, string, string][] = [
    ["trimmed", [".card", "padding", " 12px "], "padding: 4px;", "padding: 12px;"],
    ["in any case", [".tight", "MARGIN", "1px"], "margin: 0 }", "margin: 1px }"],
    ["!important once", [".loud", "color", "blue !important"], "red !important", "blue !important"],
    ["!important dropped", [".loud", "color", "blue"], "red !important", "blue"],
  ];

  for (const [name, args, before, after] of cases) {
    const code = sheet.replace(before, after);
    expect({ name, patch: set(...args) }).toEqual({ name, patch: { ok: true, code } });
  }
});

test("adds a property the rule lacks as its last declaration", () => {
  const cases: [string, string, string, string][] = [
    ["indented", ".card", "color: #0f172a;", "color: #0f172a;\n  gap: 2px;"],
    ["no semicolon", ".tight", ".tight { margin: 0 }", ".tight { margin: 0; gap: 2px }"],
    ["an empty rule", ".empty", ".empty {}", ".empty {\n  gap: 2px;\n}"],
  ];

  for (const [name, selector, before, after] of cases) {
    const patch = set(selector, "gap", "2px");
    const code = sheet.replace(before, after);

    expect({ name, patch }).toEqual({ name, patch: { ok: true, code } });
  }
});

test("sets a side in the shorthand that states it, in as few values as say it", () => {
  const cases: [string, string, string, string][] = [
    ["padding: 8px 12px", "padding-left", "20px", "padding: 8px 12px 8px 20px"],
    ["padding: 8px 12px 8px 20px", "padding-right", "20px", "padding: 8px 20px"],
    ["padding: 4px 8px 4px 4px", "padding-right", "4px", "padding: 4px"],
    ["margin: 0 auto", "margin-top", "1rem", "margin: 1rem auto 0"],
    [
      "padding: calc(1px + (2px * 3)) var(--x)",
      "padding-bottom",
      "0",
      "padding: calc(1px + (2px * 3)) var(--x) 0",
    ],
    // One value that may hold several, and a longhand that would win.
    ["padding: var(--x)", "padding-top", "1px", "padding: var(--x); padding-top: 1px"],
    [
      "padding: 1px; padding-inline: 2px",
      "padding-left",
      "3px",
      "padding: 1px; padding-inline: 2px; padding-left: 3px",
    ],
  ];

  for (const [before, property, value, after] of cases) {
    const patch = patchRule("a.css", `.a { ${before} }`, ".a", property, value);

    expect({ before, patch }).toEqual({ before, patch: { ok: true, code: `.a { ${after} }` } });
  }
});

test("an empty value removes the declaration, and no other byte", () => {
  const cases: [string, Parameters<typeof set>, string, string][] = [
    ["the first", [".card", "padding", ""], "\n  padding: 4px;", ""],
    ["the last", [".card", "color", "  "], "\n  color: #0f172a;", ""],
    ["the only one", [".tight", "margin", ""], "{ margin: 0 }", "{ }"],
    ["one the rule lacks", [".card", "gap", ""], "", ""],
  ];

  for (const [name, args, before, after] of cases) {
    const code = sheet.replace(before, after);
    expect({ name, patch: set(...args) }).toEqual({ name, patch: { ok: true, code } });
  }
});

test("refuses an edit it cannot place in one declaration", () => {
  const cases: [string, Parameters<typeof set>, string][] = [
    ["no rule", [".none", "color", "red"], "card.module.css has no rule .none"],
    ["two rules", [".twice", "margin", "0"], "card.module.css has 2 rules .twice"],
    [
      "a doubled property",
      [".once", "margin", "0"],
      ".once of card.module.css declares margin 2 times",
    ],
    ["a semicolon", [".card", "color", "red; top: 0"], `"red; top: 0" cannot be a value of color`],
    ["an open brace", [".card", "color", "red {"], `"red {" cannot be a value of color`],
    ["a close brace", [".card", "color", "red }"], `"red }" cannot be a value of color`],
    ["an open comment", [".card", "color", "red /*"], `"red /*" cannot be a value of color`],
    ["a bad property", [".card", "color: red", "blue"], `"color: red" cannot be a property`],
  ];

  for (const [name, args, reason] of cases) {
    expect({ name, patch: set(...args) }).toEqual({ name, patch: { ok: false, reason } });
  }
});

const grouped = `.nav { gap: 4px }

@media (max-width:640px) {
  .nav { gap: 2px }

  @supports (display: grid) {
    .nav { display: grid }
  }
}

@layer base {
  .nav { margin: 0 }
}

@container card (width > 20rem) {
  .nav { padding: 0 }
}

@scope (.panel) {
  .nav { color: red }
}

@keyframes in {
  from { opacity: 0 }
}

.menu {
  .nav { color: blue }
}
`;

const under = (condition: string, selector = ".nav") =>
  ruleOf("nav.module.css", grouped, selector, condition);

test("a rule in @media, @supports, @container or @layer is named by its at-rules, outermost first", () => {
  const cases: [string, number, string, string][] = [
    ["", 1, "gap", "4px"],
    ["@media (max-width: 640px)", 4, "gap", "2px"],
    ["@media (max-width:640px) @supports (display:grid)", 7, "display", "grid"],
    ["@layer base", 12, "margin", "0"],
    ["@container card (width > 20rem)", 16, "padding", "0"],
  ];

  for (const [condition, line, property, value] of cases) {
    expect({ condition, rule: under(condition) }).toEqual({
      condition,
      rule: { ok: true, line, declarations: [{ property, value }] },
    });
  }

  expect(
    patchRule("nav.module.css", grouped, ".nav", "gap", "1px", "@media (max-width: 640px)"),
  ).toEqual({ ok: true, code: grouped.replace("gap: 2px", "gap: 1px") });
});

// The top-level `.nav` above reads as one rule: the ones under @scope and in
// `.menu` are not counted.
test("a rule under another at-rule, or a condition no rule sits under, is refused", () => {
  expect(under("@scope (.panel)")).toEqual({
    ok: false,
    reason: "nav.module.css has no rule .nav in @scope (.panel)",
  });
  expect(under("@keyframes in", "from")).toEqual({
    ok: false,
    reason: "nav.module.css has no rule from in @keyframes in",
  });
  expect(under("@media (min-width: 640px)")).toEqual({
    ok: false,
    reason: "nav.module.css has no rule .nav in @media (min-width: 640px)",
  });
});

const component = `<script>
  let open = $state(false);
</script>

<h1>a</h1>

<style>
  h1 {
    font-size: 24px;
  }
</style>
`;

test("a Svelte component's rule is read and written inside its style block", () => {
  expect(ruleOf("src/App.svelte", component, "h1")).toEqual({
    ok: true,
    line: 8,
    declarations: [{ property: "font-size", value: "24px" }],
  });
  expect(patchRule("src/App.svelte", component, "h1", "color", "red")).toEqual({
    ok: true,
    code: component.replace("font-size: 24px;", "font-size: 24px;\n    color: red;"),
  });
});

const sfc = `<template>
  <h1 class="title">a</h1>
</template>

<style>
h1 { margin: 0 }
</style>

<style scoped>
h1 { color: red }
.title { color: blue }
</style>
`;

test("a Vue component's blocks count together, scoped or not", () => {
  expect(patchRule("src/App.vue", sfc, ".title", "color", "green")).toEqual({
    ok: true,
    code: sfc.replace("color: blue", "color: green"),
  });
  expect(ruleOf("src/App.vue", sfc, "h1")).toEqual({
    ok: false,
    reason: "src/App.vue has 2 rules h1",
  });
});

test("a component whose style a preprocessor reads, or a file with no style blocks, is refused", () => {
  const sass = sfc.replace("<style scoped>", `<style scoped lang="scss">`);

  expect(ruleOf("src/App.vue", sass, ".title")).toEqual({
    ok: false,
    reason: `src/App.vue has a <style lang="scss">; lienzo edits plain CSS`,
  });
  expect(ruleOf("src/App.tsx", "", ".title")).toEqual({
    ok: false,
    reason: "src/App.tsx is not a stylesheet or a component with style blocks",
  });
});

const root = path.resolve(import.meta.dir, "..", ".tmp", `rules-${process.pid}`);
const stylesheet = ".card {\n  padding: 4px;\n}\n";
const read = () => Bun.file(path.join(root, "src/card.module.css")).text();
let project: Project;

beforeAll(async () => {
  await Bun.write(path.join(root, "src/Card.tsx"), page);
  await Bun.write(path.join(root, "src/card.module.css"), stylesheet);
  await Bun.write(path.join(root, "src/nav.module.css"), nav);
  await Bun.write(path.join(root, "src/App.svelte"), component);

  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

// No stylesheet here states a min-width of its own.
const breakpoints = [640, 768, 1024, 1280].map((width) => ({ name: "", width }));

test("rule.get reads the rule an element's class names", async () => {
  expect(await run(project, "rule.get", { at: "src/Card.tsx:7:3" })).toEqual({
    ok: true,
    changed: [],
    data: {
      file: "src/card.module.css",
      line: 1,
      selector: ".card",
      condition: "",
      declarations: [{ property: "padding", value: "4px" }],
      breakpoints,
    },
  });
});

test("rule.set writes the stylesheet, and a refusal writes nothing", async () => {
  const at = "src/Card.tsx:7:3";

  expect(await run(project, "rule.set", { at, property: "padding", value: "8px" })).toEqual({
    ok: true,
    changed: ["src/card.module.css"],
  });
  expect(await run(project, "rule.set", { at, property: "color", value: "red}" })).toEqual({
    ok: false,
    reason: `"red}" cannot be a value of color`,
  });
  expect(
    await run(project, "rule.set", { at: "src/Card.tsx:8:5", property: "gap", value: "0" }),
  ).toEqual({ ok: false, reason: "src/card.module.css has no rule .card-title" });
  expect(await read()).toBe(".card {\n  padding: 8px;\n}\n");
});

// A stylesheet with one rule and an inline map whose one mapping puts the
// rule's start in `source`, as the map names it.
function mapped(selector: string, source: string, mappings: string) {
  const map = { version: 3, sources: [source], names: [], mappings };
  const inline = Buffer.from(JSON.stringify(map)).toString("base64");

  return `${selector} {\n  padding: 8px;\n}\n\n/*# sourceMappingURL=data:application/json;base64,${inline} */`;
}

// A stylesheet as Vite serves a CSS module with `css.devSourcemap`: the class
// renamed, and the rule's start mapped to 1:1 of the file.
const served = (selector: string, source: string) =>
  mapped(selector, path.join(root, source), "AAAA");

async function findAll(css: string, offsets: number[], from?: string): Promise<Result[]> {
  const params = { css, offsets: JSON.stringify(offsets), ...(from && { from }) };
  const result = await run(project, "rule.find", params);
  if (!result.ok) throw new Error(result.reason);

  return result.data as Result[];
}

const findOne = async (css: string, offset: number, from?: string) =>
  (await findAll(css, [offset], from))[0];

test("a rule the browser holds is found through its source map and written by selector", async () => {
  const css = served("._card_eoez1_1", "src/card.module.css");

  expect(await findOne(css, 0)).toEqual({
    ok: true,
    changed: [],
    data: {
      file: "src/card.module.css",
      line: 1,
      selector: ".card",
      condition: "",
      declarations: [{ property: "padding", value: "8px" }],
      breakpoints,
    },
  });

  const address = { file: "src/card.module.css", selector: ".card" };
  await run(project, "rule.set", { ...address, property: "gap", value: "2px" });
  expect(await read()).toBe(".card {\n  padding: 8px;\n  gap: 2px;\n}\n");
});

const nav = ".nav { gap: 4px }\n\n@media (max-width: 640px) {\n  .nav { gap: 2px }\n}\n";

// "EAGE", on the third line, maps column 2, where the rule in `@media` starts,
// to 4:3 of nav.module.css.
test("a rule in a group is found by where it starts, and written by its condition", async () => {
  const map = {
    version: 3,
    sources: [path.join(root, "src/nav.module.css")],
    names: [],
    mappings: ";;EAGE",
  };
  const inline = Buffer.from(JSON.stringify(map)).toString("base64");
  const css = `._nav_1 { gap: 4px }\n@media (max-width: 640px) {\n  ._nav_1 { gap: 2px }\n}\n/*# sourceMappingURL=data:application/json;base64,${inline} */`;
  const condition = "@media (max-width: 640px)";
  const asked = [css.indexOf("@media"), css.lastIndexOf("._nav_1")];

  expect(await findAll(css, asked)).toEqual([
    { ok: false, reason: "no rule of the stylesheet starts at 21" },
    {
      ok: true,
      changed: [],
      data: {
        file: "src/nav.module.css",
        line: 4,
        selector: ".nav",
        condition,
        declarations: [{ property: "gap", value: "2px" }],
        breakpoints,
      },
    },
  ]);

  const address = { file: "src/nav.module.css", selector: ".nav", condition };
  expect(
    await run(project, "rule.set", { ...address, property: "gap", value: "0", breakpoint: "768" }),
  ).toEqual({
    ok: false,
    reason: `a breakpoint is for a rule outside any at-rule, not one in ${condition}`,
  });

  await run(project, "rule.set", { ...address, property: "gap", value: "0" });
  expect(await Bun.file(path.join(root, "src/nav.module.css")).text()).toBe(
    nav.replace("gap: 2px", "gap: 0"),
  );
});

test("a rule whose source is not a stylesheet of the project, or an offset where none starts, is refused", async () => {
  expect(await findOne(served(".card", "src/card.scss"), 0)).toEqual({
    ok: false,
    reason: "src/card.scss is not a stylesheet or a component with style blocks",
  });
  expect(await findOne(served(".card", "../elsewhere.css"), 0)).toEqual({
    ok: false,
    reason: `${path.resolve(root, "../elsewhere.css")} is not a stylesheet of the project`,
  });
  expect(await findOne(served(".card", "src/card.module.css"), 3)).toEqual({
    ok: false,
    reason: "no rule of the stylesheet starts at 3",
  });
});

// vite-plugin-svelte names the component relative to the stylesheet, which
// Vite serves from the component's own path. "AAOE" maps the rule's start to
// 8:3 of App.svelte, where `h1` starts; "AAQI" to 9:5, a declaration.
test("a component's rule is found through a map that names it relative to the stylesheet", async () => {
  const from = path.join(root, "src/App.svelte");
  const find = (mappings: string, from?: string) =>
    findOne(mapped("h1.svelte-x", "App.svelte", mappings), 0, from);

  expect(await find("AAOE", from)).toEqual({
    ok: true,
    changed: [],
    data: {
      file: "src/App.svelte",
      line: 8,
      selector: "h1",
      condition: "",
      declarations: [{ property: "font-size", value: "24px" }],
      breakpoints,
    },
  });
  expect(await find("AAOE")).toEqual({
    ok: false,
    reason: "the source map of h1.svelte-x names App.svelte, relative to an unnamed file",
  });
  expect(await find("AAQI", from)).toEqual({
    ok: false,
    reason: "src/App.svelte has no rule at 9:5 that lienzo edits",
  });
});
