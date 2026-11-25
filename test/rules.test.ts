import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";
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
    declarations: [
      { property: "padding", value: "4px" },
      { property: "color", value: "#0f172a" },
    ],
  });
  expect(ruleOf("card.module.css", sheet, ".loud")).toEqual({
    ok: true,
    declarations: [{ property: "color", value: "red !important" }],
  });
});

test("names a rule by its whole selector list, spaced as the browser writes it", () => {
  expect(ruleOf("card.module.css", sheet, ".wide,\n  .card")).toEqual({
    ok: true,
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

test("refuses an edit it cannot place in one declaration", () => {
  const cases: [string, Parameters<typeof set>, string][] = [
    ["no rule", [".none", "color", "red"], "card.module.css has no rule .none"],
    ["two rules", [".twice", "margin", "0"], "card.module.css has 2 rules .twice"],
    [
      "a doubled property",
      [".once", "margin", "0"],
      ".once in card.module.css declares margin 2 times",
    ],
    ["an empty value", [".card", "color", "  "], `"  " cannot be a value of color`],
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

const root = path.resolve(import.meta.dir, "..", ".tmp", `rules-${process.pid}`);
const stylesheet = ".card {\n  padding: 4px;\n}\n";
const read = () => Bun.file(path.join(root, "src/card.module.css")).text();
let project: Project;

beforeAll(async () => {
  await Bun.write(path.join(root, "src/Card.tsx"), page);
  await Bun.write(path.join(root, "src/card.module.css"), stylesheet);

  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("rule.get reads the rule an element's class names", async () => {
  expect(await run(project, "rule.get", { at: "src/Card.tsx:7:3" })).toEqual({
    ok: true,
    changed: [],
    data: {
      file: "src/card.module.css",
      selector: ".card",
      declarations: [{ property: "padding", value: "4px" }],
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

// A stylesheet as Vite serves a CSS module with `css.devSourcemap`: the class
// renamed, and an inline map whose one mapping puts the rule's start at 1:1.
function served(selector: string, source: string) {
  const map = { version: 3, sources: [path.join(root, source)], names: [], mappings: "AAAA" };
  const inline = Buffer.from(JSON.stringify(map)).toString("base64");

  return `${selector} {\n  padding: 8px;\n}\n\n/*# sourceMappingURL=data:application/json;base64,${inline} */`;
}

test("a rule the browser holds is found through its source map and written by selector", async () => {
  const css = served("._card_eoez1_1", "src/card.module.css");
  const found = await run(project, "rule.find", { css, index: "0", selector: "._card_eoez1_1" });

  expect(found).toEqual({
    ok: true,
    changed: [],
    data: {
      file: "src/card.module.css",
      selector: ".card",
      declarations: [{ property: "padding", value: "8px" }],
    },
  });

  const address = { file: "src/card.module.css", selector: ".card" };
  await run(project, "rule.set", { ...address, property: "gap", value: "2px" });
  expect(await read()).toBe(".card {\n  padding: 8px;\n  gap: 2px;\n}\n");
});

test("a rule whose source is not a stylesheet of the project, or not at its index, is refused", async () => {
  const find = (css: string, index: string, selector: string) =>
    run(project, "rule.find", { css, index, selector });

  expect(await find(served(".card", "src/card.scss"), "0", ".card")).toEqual({
    ok: false,
    reason: "src/card.scss is not a .css file",
  });
  expect(await find(served(".card", "../elsewhere.css"), "0", ".card")).toEqual({
    ok: false,
    reason: `${path.resolve(root, "../elsewhere.css")} is not a stylesheet of the project`,
  });
  expect(await find(served(".card", "src/card.module.css"), "0", ".other")).toEqual({
    ok: false,
    reason: "the stylesheet has no rule .other at 0",
  });
});
