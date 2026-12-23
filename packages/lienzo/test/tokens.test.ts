import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";
import type { TokenData } from "../src/protocol.ts";
import { patchToken, tokens } from "../src/source/tokens.ts";

const sheet = `@import "tailwindcss";

@theme {
  --color-*: initial;
  --color-brand:   #0f172a ;
  --font-body: "Inter",
    sans-serif;
}

:root {
  --gap: 1rem;
}

.dark {
  --gap: 2rem;
}
`;

test("reads the tokens of @theme and :root, and what a theme gives them", () => {
  const found = tokens("style.css", sheet).map(({ name, value, theme }) =>
    theme ? [name, value, theme] : [name, value],
  );

  expect(found).toEqual([
    ["--color-brand", "#0f172a"],
    ["--font-body", `"Inter",\n    sans-serif`],
    ["--gap", "1rem"],
    ["--gap", "2rem", ".dark"],
  ]);
});

const system = "@media (prefers-color-scheme: dark)";

test.each([
  [`:root[data-theme="dark"] { --gap: 2rem; }`, `:root[data-theme="dark"]`],
  [`.dark, .dark-theme { --gap: 2rem; }`, ".dark, .dark-theme"],
  [`${system} { :root { --gap: 2rem; } }`, system],
  [`:root { ${system} { --gap: 2rem; } }`, system],
  [`:root { @variant dark { --gap: 2rem; } }`, "@variant dark"],
  [`${system} { :root:not(.light) { --gap: 2rem; } }`, `${system} :root:not(.light)`],
  [`@media screen { .dark { --gap: 2rem; } }`, "@media screen .dark"],
])("sets the value a theme gives a token: %s", (rule, theme) => {
  const css = `:root { --gap: 1rem; }\n${rule}\n`;

  expect(tokens("a.css", css).map((token) => token.theme)).toEqual([undefined, theme]);
  expect(patchToken("a.css", css, "--gap", "3rem", theme)).toEqual({
    ok: true,
    code: css.replace("2rem", "3rem"),
  });
  expect(patchToken("a.css", css, "--gap", "3rem")).toEqual({
    ok: true,
    code: css.replace("1rem", "3rem"),
  });
});

test.each([
  [".dark {\n  --ink: #fff;\n}\n", ".dark {\n  --ink: #fff;\n  --gap: 3rem;\n}\n"],
  [".dark {\n  --ink: #fff\n}\n", ".dark {\n  --ink: #fff;\n  --gap: 3rem;\n}\n"],
  [".dark { --ink: #fff; }\n", ".dark { --ink: #fff; --gap: 3rem; }\n"],
])("adds a token to a theme that gives it no value: %j", (rule, next) => {
  const css = ":root { --gap: 1rem; --ink: #000; }\n\n";

  expect(patchToken("a.css", css + rule, "--gap", "3rem", ".dark")).toEqual({
    ok: true,
    code: css + next,
  });
});

test.each([
  ".card { --gap: 2rem; }",
  ".dark .card { --gap: 2rem; }",
  "@media (max-width: 640px) { :root { --gap: 2rem; } }",
  "@media (max-width: 640px) { .dark { --gap: 2rem; } }",
])("a variable set for less than a theme is no token: %s", (rule) => {
  expect(tokens("a.css", rule)).toEqual([]);
});

test("an override inside a condition is not a second token", () => {
  const responsive = `@layer base {
  :root { --gap: 1rem; }
}

@media (max-width: 640px) {
  :root { --gap: 0.5rem; }
}
`;

  expect(tokens("a.css", responsive).map(({ value }) => value)).toEqual(["1rem"]);
  expect(patchToken("a.css", responsive, "--gap", "2rem")).toEqual({
    ok: true,
    code: responsive.replace("1rem", "2rem"),
  });
});

test("rewrites only the value", () => {
  const patch = patchToken("style.css", sheet, "--color-brand", " #ff0000 ");

  expect(patch).toEqual({ ok: true, code: sheet.replace("#0f172a", "#ff0000") });

  const loud = ":root { --gap: 1rem !important; }\n";
  expect(tokens("a.css", loud).map(({ value }) => value)).toEqual(["1rem !important"]);
  expect(patchToken("a.css", loud, "--gap", "2rem !important")).toEqual({
    ok: true,
    code: ":root { --gap: 2rem !important; }\n",
  });
});

test("refuses a value that would end the declaration", () => {
  const patch = patchToken("style.css", sheet, "--gap", "1rem; color: red");

  expect(patch).toEqual({ ok: false, reason: `"1rem; color: red" cannot be a token value` });
  expect(patchToken("style.css", sheet, "--gap", "1rem /*")).toEqual({
    ok: false,
    reason: `"1rem /*" cannot be a token value`,
  });
});

test("refuses a token the file declares twice or not at all", () => {
  const twice = ":root { --gap: 1rem; }\n@theme { --gap: 2rem; }\n";

  expect(patchToken("a.css", twice, "--gap", "3rem")).toEqual({
    ok: false,
    reason: "a.css declares --gap 2 times",
  });
  expect(patchToken("a.css", twice, "--none", "3rem")).toEqual({
    ok: false,
    reason: "a.css declares no token --none",
  });
});

const root = path.resolve(import.meta.dir, "..", ".tmp", `tokens-${process.pid}`);
let project: Project;

beforeAll(async () => {
  await mkdir(path.join(root, "node_modules/kit"), { recursive: true });

  await Bun.write(path.join(root, "src/style.css"), "@theme {\n  --color-brand: #0f172a;\n}\n");
  await Bun.write(path.join(root, "src/other.css"), ":root {\n  --color-brand: #111;\n}\n");
  await Bun.write(path.join(root, "src/base.css"), ":root {\n  --gap: 1rem;\n}\n");
  await Bun.write(path.join(root, "node_modules/kit/kit.css"), ":root { --kit: 1px; }\n");

  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("token.list reads the project's stylesheets and skips installed ones", async () => {
  const result = await run(project, "token.list", {});

  expect(result).toEqual({
    ok: true,
    changed: [],
    data: [
      { name: "--gap", value: "1rem", file: "src/base.css" },
      { name: "--color-brand", value: "#111", file: "src/other.css" },
      { name: "--color-brand", value: "#0f172a", file: "src/style.css" },
    ],
  });
});

test("token.set writes the stylesheet that declares the token", async () => {
  const result = await run(project, "token.set", { name: "--gap", value: "2rem" });

  expect(result).toEqual({ ok: true, changed: ["src/base.css"] });
  expect(await Bun.file(path.join(root, "src/base.css")).text()).toBe(
    ":root {\n  --gap: 2rem;\n}\n",
  );
});

test("token.set writes the value of one theme", async () => {
  const file = path.join(root, "src/base.css");
  const before = await Bun.file(file).text();
  const css = `:root {\n  --gap: 1rem;\n}\n\n.dark {\n  --gap: 2rem;\n  --only-dark: 1;\n}\n`;
  await Bun.write(file, css);

  const { data } = (await run(project, "token.list", {})) as { data: TokenData[] };
  expect(data.filter((token) => token.file === "src/base.css")).toEqual([
    { name: "--gap", value: "1rem", file: "src/base.css" },
    { name: "--gap", value: "2rem", file: "src/base.css", theme: ".dark" },
  ]);

  const params = { name: "--gap", value: "3rem" };
  expect(await run(project, "token.set", { ...params, theme: ".light" })).toEqual({
    ok: false,
    reason: "no values for the theme .light in any stylesheet",
  });
  await run(project, "token.set", { ...params, theme: ".dark" });
  expect(await Bun.file(file).text()).toBe(css.replace("2rem", "3rem"));
  await Bun.write(file, before);
});

test("token.set asks for the file when two declare the token", async () => {
  const params = { name: "--color-brand", value: "#f00" };

  expect(await run(project, "token.set", params)).toEqual({
    ok: false,
    reason: "--color-brand is declared in src/other.css and src/style.css; pass file",
  });
  expect(await run(project, "token.set", { ...params, file: "src/other.css" })).toEqual({
    ok: true,
    changed: ["src/other.css"],
  });
});
