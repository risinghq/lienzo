import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject, type Project } from "../src/project/project.ts";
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

test("reads the tokens of @theme and :root, and no other variable", () => {
  const found = tokens("style.css", sheet).map(({ name, value }) => [name, value]);

  expect(found).toEqual([
    ["--color-brand", "#0f172a"],
    ["--font-body", `"Inter",\n    sans-serif`],
    ["--gap", "1rem"],
  ]);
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
