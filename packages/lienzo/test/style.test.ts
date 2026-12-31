import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { run } from "../src/commands/registry.ts";
import { canonicalizer } from "../src/project/canonical.ts";
import { designOf } from "../src/project/design.ts";
import { loadProject, type Project } from "../src/project/project.ts";
import { declarationsOf, replacedBy, utilitiesOf } from "../src/source/style.ts";
import type { StyleData } from "../src/protocol.ts";

const root = path.join(tmpdir(), `lienzo-style-${process.pid}`);
const repo = path.resolve(import.meta.dir, "..");

const page = `import styles from "./card.module.css";

export const Page = () => (
  <main className="flex p-2 text-white md:p-3">
    <p className={styles.card}>Hi</p>
  </main>
);
`;
const css = `@import "tailwindcss";\n\n@theme {\n  --color-brand: #0f172a;\n  --spacing-gutter: 1.5rem;\n}\n`;
const card = ".card {\n  padding: 4px;\n}\n";

const main = "src/Page.tsx:4:3";
const module = "src/Page.tsx:5:5";
const file = (name: string) => Bun.file(path.join(root, "src", name)).text();
let project: Project;

beforeAll(async () => {
  await mkdir(path.join(root, "src"), { recursive: true });
  // `@import "tailwindcss"` resolves from the stylesheet's folder.
  await symlink(path.join(repo, "node_modules"), path.join(root, "node_modules"));
  await Bun.write(path.join(root, "package.json"), `{ "dependencies": { "tailwindcss": "4" } }`);
  await Bun.write(path.join(root, "src/style.css"), css);
  await Bun.write(path.join(root, "src/card.module.css"), card);
  await Bun.write(path.join(root, "src/Page.tsx"), page);

  project = await loadProject(root);
});

afterAll(() => rm(root, { recursive: true, force: true }));

test("style.set writes the utility the theme names, in place of the one it overrides", async () => {
  expect(await run(project, "style.set", { at: main, property: "padding", value: "16px" })).toEqual(
    { ok: true, changed: ["src/Page.tsx"], data: { class: "p-4" } },
  );
  await run(project, "style.set", { at: main, property: "padding", value: "2rem", variant: "md" });
  await run(project, "style.set", { at: main, property: "background-color", value: "#0f172a" });
  await run(project, "style.set", { at: main, property: "scroll-snap-type", value: "x mandatory" });

  expect(await file("Page.tsx")).toContain(
    `className="flex p-4 text-white md:p-8 bg-brand [scroll-snap-type:x_mandatory]"`,
  );
  // Tailwind indexes its utilities on the first canonicalization.
}, 30_000);

test("class.set replaces a class of the project's own theme, and the other way round", async () => {
  const before = await file("Page.tsx");
  const set = (name: string) => run(project, "class.set", { at: main, class: name });

  await set("p-gutter");
  expect(await file("Page.tsx")).toBe(before.replace("flex p-4 text", "flex p-gutter text"));
  await set("p-4");
  expect(await file("Page.tsx")).toBe(before);
});

test("style.get names each property, the class that sets it and its variant", async () => {
  const result = await run(project, "style.get", { at: main });
  const data = (result.ok && result.data) as StyleData;

  expect(data.source).toBe("tailwind");
  expect(data.declarations).toContainEqual({
    property: "padding",
    value: "calc(0.25rem * 8)",
    variant: "md",
    class: "md:p-8",
  });
  expect(data.declarations).toContainEqual({
    property: "background-color",
    value: "#0f172a",
    variant: "",
    class: "bg-brand",
  });
  expect(data.source === "tailwind" && data.breakpoints[1]).toEqual({ name: "md", width: 768 });
});

test("utilities come in the order that keeps what they override, without other classes", async () => {
  const design = (await designOf(project, "src/Page.tsx"))!.system;

  expect(utilitiesOf(design, "md:p-8 card px-2 from-brand p-4")).toEqual([
    "from-brand",
    "p-4",
    "px-2",
    "md:p-8",
  ]);
});

test("what a utility sets on some screens only, or on another element, is left out", async () => {
  const design = (await designOf(project, "src/Page.tsx"))!.system;

  expect(declarationsOf(design, "container md:container")).toEqual([
    { property: "width", value: "100%", variant: "", class: "container" },
    { property: "width", value: "100%", variant: "md", class: "md:container" },
  ]);
  expect(declarationsOf(design, "placeholder-brand divide-brand w-1/2 -mt-[3px]")).toEqual([
    { property: "width", value: "calc(1 / 2 * 100%)", variant: "", class: "w-1/2" },
    { property: "margin-top", value: "calc(3px * -1)", variant: "", class: "-mt-[3px]" },
  ]);
});

test("a replaced design answers the edit in flight, and a broken one rejects it", async () => {
  const base = path.join(root, "src");
  const replaced = canonicalizer({ source: css, base });
  const answer = replaced.canonical("[padding:16px]");
  replaced.close();
  expect(await answer).toBe("p-4");

  const broken = canonicalizer({ source: `@import "./missing.css";`, base });
  await expect(broken.canonical("[padding:16px]")).rejects.toThrow();
}, 30_000);

test("an edit right after a token changed is named by the new theme", async () => {
  const before = await file("Page.tsx");
  const set = async (property: string, value: string) => {
    const result = await run(project, "style.set", { at: main, property, value });
    return result.ok && result.data;
  };
  await run(project, "token.set", { name: "--color-brand", value: "#123456" });

  expect(await set("margin-top", "4px")).toEqual({ class: "mt-1" });
  expect(await set("color", "#0f172a")).toEqual({ class: "text-[#0f172a]" });
  expect(await set("color", "#123456")).toEqual({ class: "text-brand" });

  // Named only once the first theme is indexed again, for the tests after this.
  await run(project, "token.set", { name: "--color-brand", value: "#0f172a" });
  expect(await set("color", "#0f172a")).toEqual({ class: "text-brand" });
  await Bun.write(path.join(root, "src/Page.tsx"), before);
}, 30_000);

test("a theme variable becomes its utility, and either replaces the other", async () => {
  const before = await file("Page.tsx");
  const set = async (property: string, value: string) => {
    const result = await run(project, "style.set", { at: main, property, value });
    return result.ok && result.data;
  };

  // `mt-gutter` is as long, and the scale's own step wins.
  expect(await set("margin-top", "24px")).toEqual({ class: "mt-6" });
  expect(await set("margin-top", "-4px")).toEqual({ class: "-mt-1" });
  expect(await set("margin-top", "var(--spacing-gutter)")).toEqual({ class: "mt-gutter" });
  expect(await file("Page.tsx")).toContain(`[scroll-snap-type:x_mandatory] mt-gutter"`);
  await set("margin-top", "8px");
  expect(await file("Page.tsx")).toContain(`[scroll-snap-type:x_mandatory] mt-2"`);

  expect(await set("color", "var(--color-brand)")).toEqual({ class: "text-brand" });
  await set("color", "#fff");
  await set("margin-top", "");
  expect(await file("Page.tsx")).toBe(before);
});

test("a length the theme names as a text size becomes that size's utility", async () => {
  const before = await file("Page.tsx");
  const set = async (value: string, variant = "") => {
    const params = { at: main, property: "font-size", value, variant };
    const result = await run(project, "style.set", params);
    return result.ok && result.data;
  };

  expect(await set("61px")).toEqual({ class: "text-[61px]" });
  expect(await set("60px")).toEqual({ class: "text-6xl" });
  expect(await set("1.125rem", "md")).toEqual({ class: "md:text-lg" });
  expect(await file("Page.tsx")).toContain(`[scroll-snap-type:x_mandatory] text-6xl md:text-lg"`);

  await set("");
  await set("", "md");
  expect(await file("Page.tsx")).toBe(before);
});

test("a border width, a shadow, a family or a size replaces its own utility and no other", async () => {
  const before = await file("Page.tsx");
  const after = async (list: string, property: string, value: string) => {
    await Bun.write(path.join(root, "src/Page.tsx"), before.replace("flex p-4", list));
    await run(project, "style.set", { at: main, property, value });
    const [, written] = /className="(.*?) text-white/.exec(await file("Page.tsx"))!;

    return written;
  };

  expect(await after("border-2 border-brand", "border-width", "1px")).toBe("border border-brand");
  expect(await after("shadow-md ring-2", "box-shadow", "0 1px 2px #0003")).toBe(
    "shadow-[0_1px_2px_#0003] ring-2",
  );
  expect(await after("shadow-md ring-2", "box-shadow", "var(--shadow-lg)")).toBe(
    "shadow-lg ring-2",
  );
  expect(await after("shadow-md ring-2", "box-shadow", "")).toBe("ring-2");
  expect(await after("shadow-md shadow-black/5", "box-shadow", "0 1px 2px #0003")).toBe(
    "shadow-[0_1px_2px_#0003]",
  );
  expect(await after("font-sans font-bold", "font-family", "Georgia, serif")).toBe(
    "font-[family-name:Georgia,serif] font-bold",
  );
  expect(await after("w-4", "width", "320px")).toBe("w-80");

  await Bun.write(path.join(root, "src/Page.tsx"), before);
});

test("a shadow is stated with its own colour, and a ring is not one", async () => {
  const { system } = (await designOf(project, "src/Page.tsx"))!;
  const shadows = (list: string) =>
    declarationsOf(system, list)
      .filter(({ property }) => property === "box-shadow")
      .map(({ value }) => value);

  expect(shadows("shadow-sm ring-2")).toEqual([
    "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)",
  ]);
  expect(shadows("shadow-[0_1px_2px_#000] shadow-brand")).toEqual(["0 1px 2px #0f172a"]);
  expect(shadows("shadow-none")).toEqual(["none"]);
  expect(shadows("ring-2")).toEqual([]);
});

test("a text size leaves the leading that rules its line height", async () => {
  const { system } = (await designOf(project, "src/Page.tsx"))!;

  expect(replacedBy(system, "leading-none text-5xl [font-size:3rem]", "text-6xl")).toEqual(
    new Set(["[font-size:3rem]"]),
  );
});

test("an empty value removes the classes that set the property under that variant", async () => {
  await run(project, "style.set", { at: main, property: "padding", value: "", variant: "md" });

  expect(await file("Page.tsx")).toContain(`className="flex p-4 text-white bg-brand`);
});

test("a variant the theme lacks is refused and the file is kept", async () => {
  const before = await file("Page.tsx");
  const result = await run(project, "style.set", {
    at: main,
    property: "padding",
    value: "1px",
    variant: "bogus",
  });

  expect(result).toEqual({
    ok: false,
    reason: "Tailwind cannot write padding: 1px under the variant bogus",
  });
  expect(await file("Page.tsx")).toBe(before);
});

test("an element styled by a CSS module gets its rule written, and takes no variant", async () => {
  await run(project, "style.set", { at: module, property: "color", value: "red" });
  expect(await file("card.module.css")).toBe(".card {\n  padding: 4px;\n  color: red;\n}\n");

  const narrowed = await run(project, "style.set", {
    at: module,
    property: "color",
    value: "blue",
    variant: "md",
  });
  expect(narrowed.ok).toBe(false);
  expect(await file("card.module.css")).toContain("color: red;");
});

const sheet = (text: string) => Bun.write(path.join(root, "src/card.module.css"), text);

const setFrom = (breakpoint: string, property: string, value: string) =>
  run(project, "style.set", { at: module, property, value, breakpoint });

test("a breakpoint opens a block after the rule, and the next edit writes in it", async () => {
  await sheet(".card {\n  padding: 4px;\n}\n\n.other {\n  color: red;\n}\n");

  await setFrom("768", "padding", "8px");
  await setFrom("768", "color", "blue");

  expect(await file("card.module.css")).toBe(
    ".card {\n  padding: 4px;\n}\n\n" +
      "@media (min-width: 768px) {\n  .card {\n    padding: 8px;\n    color: blue;\n  }\n}\n\n" +
      ".other {\n  color: red;\n}\n",
  );
});

test("a new block goes between the rule's blocks from smaller and larger widths", async () => {
  const block = (query: string, padding: string) =>
    `@media (${query}) {\n\t.card {\n\t\tpadding: ${padding};\n\t}\n}\n`;
  const base = ".card {\n\tpadding: 4px;\n}\n";
  const larger = block("min-width: 1280px", "9px");
  await sheet([base, block("width >= 40rem", "6px"), larger].join("\n"));

  await setFrom("1024", "padding", "8px");
  await setFrom("640", "padding", "7px");

  expect(await file("card.module.css")).toBe(
    [base, block("width >= 40rem", "7px"), block("min-width: 1024px", "8px"), larger].join("\n"),
  );
});

test("the project's media queries give the breakpoints and the wording of a new block", async () => {
  const widths = async () => {
    const result = await run(project, "style.get", { at: module });
    const { breakpoints } = (result as { data: StyleData }).data;
    return breakpoints.map(({ width }) => width);
  };
  const other = path.join(root, "src/other.css");

  await sheet(card);
  expect(await widths()).toEqual([640, 768, 1024, 1280]);

  await Bun.write(
    other,
    `@media screen and (min-width: 60em) { a { color: red } }
     @media (min-width: 500px) { a { color: red } }
     @media (max-width: 300px) { a { color: red } }`,
  );
  expect(await widths()).toEqual([500, 960]);

  await setFrom("960", "padding", "8px");
  expect(await file("card.module.css")).toContain("@media screen and (min-width: 60em) {");

  await rm(other);
});

test("with Tailwind a breakpoint is the theme's variant, or the width itself", async () => {
  const set = (params: Record<string, string>) =>
    run(project, "style.set", { at: main, property: "gap", value: "4px", ...params });

  expect(await set({ breakpoint: "1024" })).toMatchObject({ data: { class: "lg:gap-1" } });
  expect(await set({ breakpoint: "900" })).toMatchObject({ data: { class: "min-[900px]:gap-1" } });
  expect(await set({ breakpoint: "768", variant: "hover" })).toMatchObject({
    data: { class: "md:hover:gap-1" },
  });
});

test("a breakpoint that is no width, or a value that spills, changes nothing", async () => {
  await sheet(card);

  for (const width of ["0", "-5", "wide", ""]) {
    expect((await setFrom(width, "padding", "8px")).ok).toBe(false);
  }
  expect((await setFrom("768", "padding", "8px; }")).ok).toBe(false);

  expect(await file("card.module.css")).toBe(card);
});

// Last in the file: it leaves other stylesheets behind.
test("the design is read again when a stylesheet the entry imports changes, and only then", async () => {
  const write = (name: string, source: string) => Bun.write(path.join(root, "src", name), source);
  const systemNow = async () => (await designOf(project, "src/Page.tsx"))!.system;
  const theme = (width: string) =>
    write("theme.css", `@theme {\n  --breakpoint-wide: ${width};\n}\n`);
  const classAt = async (breakpoint: string) => {
    const params = { at: main, property: "gap", value: "4px", breakpoint };
    const result = await run(project, "style.set", params);
    return result.ok && result.data;
  };

  const held = await systemNow();
  await write("card.module.css", `${card}\n.other {\n  gap: 1px;\n}\n`);
  expect((await systemNow()) === held).toBe(true);

  await theme("100rem");
  await write("base.css", `@import "./theme.css";\n`);
  await write("style.css", `@import "./base.css";\n${css}`);
  expect(await classAt("1600")).toEqual({ class: "wide:gap-1" });

  await theme("110rem");
  expect(await classAt("1760")).toEqual({ class: "wide:gap-1" });
}, 30_000);
