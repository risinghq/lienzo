import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { loadProject } from "../src/project/project.ts";
import { withClass, withoutClass, withPlainClass } from "../src/source/tailwind.ts";

test("a class replaces the one it overrides, in place", () => {
  expect(withClass("rounded p-2 text-white", "p-8")).toBe("rounded p-8 text-white");
});

test("a variant is a different slot", () => {
  expect(withClass("p-2 md:p-3", "md:p-8")).toBe("p-2 md:p-8");
  expect(withClass("p-2", "md:p-8")).toBe("p-2 md:p-8");
});

test("a shorthand replaces every longhand it covers", () => {
  expect(withClass("px-2 flex py-4", "p-8")).toBe("p-8 flex");
});

test("a class already present is not repeated", () => {
  expect(withClass("flex gap-2", "flex")).toBe("flex gap-2");
});

test("an unrelated class goes last", () => {
  expect(withClass("flex", "gap-2")).toBe("flex gap-2");
  expect(withClass("", "gap-2")).toBe("gap-2");
});

test("a plain class goes last and replaces nothing", () => {
  expect(withPlainClass("card p-2", "p-8")).toBe("card p-2 p-8");
  expect(withPlainClass("card  wide", "card")).toBe("card wide");
});

test("removing a class leaves the rest", () => {
  expect(withoutClass("flex  gap-2 p-2", "gap-2")).toBe("flex p-2");
});

// Outside this repository, whose own manifest declares tailwindcss.
const root = path.join(tmpdir(), `lienzo-plain-${process.pid}`);
const page = 'export const Page = () => <p className="card p-2">Hi</p>;\n';

beforeAll(async () => {
  await Bun.write(path.join(root, "package.json"), `{ "dependencies": { "react": "19" } }`);
  await Bun.write(path.join(root, "src/Page.tsx"), page);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("class.set replaces nothing in a project without Tailwind", async () => {
  const project = await loadProject(root);
  const at = `src/Page.tsx:1:${page.indexOf("<p") + 1}`;

  const result = await run(project, "class.set", { at, class: "p-8" });

  expect(project.tailwind).toBe(false);
  expect(result).toEqual({ ok: true, changed: ["src/Page.tsx"] });
  expect(await Bun.file(path.join(root, "src/Page.tsx")).text()).toBe(
    page.replace("card p-2", "card p-2 p-8"),
  );
});

test("a project that depends on tailwindcss has Tailwind", async () => {
  const fixture = await loadProject(path.resolve(import.meta.dir, "..", "fixture", "react"));

  expect(fixture.tailwind).toBe(true);
});
