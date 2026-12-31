import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";
import { run } from "../src/commands/registry.ts";
import { history } from "../src/project/history.ts";
import { loadProject, type Project } from "../src/project/project.ts";
import type { ImageData, ImagesData } from "../src/protocol.ts";
import { keepFile } from "../src/serve/files.ts";
import { keepImage } from "../src/serve/images.ts";

const top = path.resolve(import.meta.dir, "..", ".tmp", `image-${process.pid}`);

const pngOf = (width: number, height: number) => PNG.sync.write(new PNG({ width, height }));

const SITE = "src/pages/Site";
const JSX = `export const Site = () => (\n  <main>\n    <p>Hi</p>\n  </main>\n);\n`;
const SVELTE = `<main>\n  <p>Hi</p>\n</main>\n`;

// A project of each framework, and how its page shows `src/assets/wide-hero.png`
// and `cup.png` of the folder the site serves.
const PROJECTS = [
  {
    needs: "react",
    page: `${SITE}.tsx`,
    source: JSX,
    imported: [
      `import wideHero from "../assets/wide-hero.png";`,
      `<img src={wideHero} alt="A hall" width={40} height={10} />`,
    ],
    served: `<img src="/cup.png" alt="" width={20} height={30} />`,
  },
  {
    needs: "next",
    page: `${SITE}.tsx`,
    source: JSX,
    imported: [
      `import wideHero from "../assets/wide-hero.png";`,
      `<img src={wideHero.src} alt="A hall" width={40} height={10} />`,
    ],
    served: `<img src="/cup.png" alt="" width={20} height={30} />`,
  },
  {
    needs: "vue",
    page: `${SITE}.vue`,
    source: `<template>\n  <main>\n    <p>Hi</p>\n  </main>\n</template>\n`,
    imported: [`<img src="../assets/wide-hero.png" alt="A hall" width="40" height="10" />`],
    served: `<img src="/cup.png" alt="" width="20" height="30" />`,
  },
  {
    needs: "@sveltejs/kit",
    page: `${SITE}.svelte`,
    source: SVELTE,
    imported: [
      `import wideHero from "../assets/wide-hero.png";`,
      `<img src={wideHero} alt="A hall" width="40" height="10" />`,
    ],
    served: `<img src="/cup.png" alt="" width="20" height="30" />`,
  },
  {
    needs: "astro",
    page: `${SITE}.astro`,
    source: `---\n---\n${SVELTE}`,
    imported: [
      `import wideHero from "../assets/wide-hero.png";`,
      `<img src={wideHero.src} alt="A hall" width="40" height="10" />`,
    ],
    served: `<img src="/cup.png" alt="" width="20" height="30" />`,
  },
];

const HERO = "src/assets/wide-hero.png";

async function projectOf(needs: string, page: string, source: string): Promise<Project> {
  const root = path.join(top, needs.replace("/", "-"));
  const folder = needs === "@sveltejs/kit" ? "static" : "public";
  const manifest = { dependencies: { [needs]: "*", tailwindcss: "*" } };

  await Bun.write(path.join(root, "package.json"), JSON.stringify(manifest));
  await Bun.write(path.join(root, HERO), pngOf(40, 10));
  await Bun.write(path.join(root, folder, "cup.png"), pngOf(20, 30));
  await Bun.write(path.join(root, page), source);

  return loadProject(root);
}

function addressOf(source: string, page: string, tag: string): string {
  const lines = source.split("\n");
  const line = lines.findIndex((one) => one.includes(tag));

  return `${page}:${line + 1}:${lines[line]!.indexOf(tag) + 1}`;
}

afterAll(() => rm(top, { recursive: true, force: true }));

test.each(PROJECTS)("shows an image the way a $needs page names one", async (one) => {
  const { needs, page, source, imported, served } = one;
  const project = await projectOf(needs, page, source);
  const at = addressOf(source, page, "<p>");
  const code = () => Bun.file(path.join(project.root, page)).text();

  const params = { at, place: "after", file: HERO, alt: "A hall" };
  const first = await run(project, "image.insert", params);
  expect(first).toMatchObject({ ok: true, changed: [page] });
  for (const line of imported) expect(await code()).toContain(line);
  // The answer is the address of the new element.
  const { at: added } = (first as { data: { at: string } }).data;
  expect((await run(project, "element.get", { at: added })).data).toMatchObject({ tag: "img" });

  const folder = needs === "@sveltejs/kit" ? "static" : "public";
  const file = `${folder}/cup.png`;
  await run(project, "image.insert", { at: added, place: "after", file });
  expect(await code()).toContain(served);

  // The width stays and the height follows the other image. Its import goes
  // with the last tag that shows it.
  await run(project, "image.set", { at: added, file });
  expect(await code()).toContain(
    served.replace(`alt=""`, `alt="A hall"`).replace(/20(.*)30/, "40$160"),
  );
  expect(await code()).not.toContain("wide-hero");
});

const NEXT_PAGE = `import Image from "next/image";
import cup from "../../public/cup.png";
export const Site = () => (
  <main>
    <p>Hi</p>
    <Image src={cup} alt="" placeholder="blur" sizes="50vw" />
  </main>
);
`;
const ASTRO_PAGE = `---
import { Image } from "astro:assets";
---
<main>
  <p>Hi</p>
  <Image src="/docs/cup.png" alt="" width="20" height="30" />
</main>
`;

// A page that uses its framework's image component, and how that component then
// shows an imported file and `cup.png` by its address.
const COMPONENTS = [
  {
    needs: "next",
    page: `${SITE}.tsx`,
    source: NEXT_PAGE,
    imported: `<Image src={wideHero} alt="A hall" />`,
    changed: `<Image src={wideHero} alt="" placeholder="blur" sizes="50vw" />`,
    served: `<Image src="/cup.png" width={20} height={30} alt="A hall" />`,
  },
  {
    needs: "astro",
    page: `${SITE}.astro`,
    source: ASTRO_PAGE,
    base: "/docs/",
    imported: `<Image src={wideHero} alt="A hall" />`,
    changed: `<Image src={wideHero} alt="" width="20" height="5" />`,
    served: `<Image src="/docs/cup.png" width="20" height="30" alt="A hall" />`,
  },
];

test.each(COMPONENTS)("shows an image in the image component of $needs", async (one) => {
  const { needs, page, source, base, imported, changed, served } = one;
  const project = { ...(await projectOf(needs, page, source)), base };
  const code = () => Bun.file(path.join(project.root, page)).text();

  const at = addressOf(source, page, "<Image");
  const { data } = await run(project, "image.get", { at });
  expect(data).toEqual({ file: "public/cup.png", alt: "" });
  await run(project, "image.set", { at, file: HERO });
  expect(await code()).toContain(changed);

  const beside = { at: addressOf(source, page, "<p>"), place: "after", file: HERO, alt: "A hall" };
  await Bun.write(path.join(project.root, page), source);
  const { data: placed } = await run(project, "image.insert", beside);
  expect(await code()).toContain(imported);

  // An address tells the component no size, so the tag takes the file's.
  await run(project, "image.set", { at: (placed as { at: string }).at, file: "public/cup.png" });
  expect(await code()).toContain(served);
});

test("a Vite project under a base imports the images its site serves", async () => {
  const page = `${SITE}.tsx`;
  const held = await projectOf("react", page, JSX);
  const project = { ...held, base: "/docs/" };
  const at = addressOf(JSX, page, "<p>");

  const result = await run(project, "image.insert", { at, place: "after", file: "public/cup.png" });
  const code = await Bun.file(path.join(project.root, page)).text();
  expect(code).toContain(`import cup from "/cup.png";`);
  expect(code).toContain(`<img src={cup} alt="" width={20} height={30} />`);

  const { at: added } = result.data as { at: string };
  expect((await run(project, "image.get", { at: added })).data).toMatchObject({
    file: "public/cup.png",
  });
});

const PAGE = "src/Page.tsx";
let project: Project;
let past: ReturnType<typeof history>;

const pageCode = () => Bun.file(path.join(project.root, PAGE)).text();
const recording = (over: Partial<Project> = {}): Project => ({
  ...project,
  record: (changes) => past.record(changes, "human", { title: "Edit" }),
  ...over,
});

const PAGE_CODE = `import styles from "./page.module.css";
import cup from "./cup.png";
export const Page = ({ photo }: { photo: string }) => (
  <main className={styles.main}>
    <p>Hi</p>
    <img src={photo} alt={photo} />
    <picture><source srcSet="/a.webp" /><img src={cup} alt="" /></picture>
  </main>
);
`;

beforeAll(async () => {
  const root = path.join(top, "plain");
  await Bun.write(path.join(root, "package.json"), `{ "dependencies": { "react": "*" } }`);
  await Bun.write(path.join(root, "src/cup.png"), pngOf(20, 30));
  // This package's own manifest, in a folder above, names Tailwind.
  project = { ...(await loadProject(root)), tailwind: false };
});

beforeEach(async () => {
  await rm(path.join(project.root, "src/new.png"), { force: true });
  await Bun.write(path.join(project.root, PAGE), PAGE_CODE);
  await Bun.write(path.join(project.root, "src/page.module.css"), `.main {\n  margin: 0;\n}\n`);
  past = history(project);
});

test("a new image and the tag that shows it are one step", async () => {
  const name = (await keepImage(project, pngOf(8, 6)))!;
  const at = addressOf(PAGE_CODE, PAGE, "<p>");
  const file = "src/new.png";

  const result = await run(recording(), "image.insert", { at, place: "after", file, name });
  expect(result).toMatchObject({ ok: true });
  expect(await pageCode()).toContain(`import newImage from "./new.png";`);
  // Without Tailwind, a rule keeps a large image in the room it has.
  const sheet = await Bun.file(path.join(project.root, "src/page.module.css")).text();
  expect(sheet).toContain("max-width: 100%");

  await past.undo("canvas");
  expect(await pageCode()).toBe(PAGE_CODE);
  expect(await Bun.file(path.join(project.root, file)).exists()).toBe(false);

  await past.redo("canvas");
  const back = await Bun.file(path.join(project.root, file)).bytes();
  expect(Buffer.from(back).equals(pngOf(8, 6))).toBe(true);
});

test("refuses what it cannot show, and leaves the project as it was", async () => {
  const name = (await keepImage(project, pngOf(8, 6)))!;
  const svg = (await keepFile(project, "logo.svg", Buffer.from("<svg/>")))!;
  const text = addressOf(PAGE_CODE, PAGE, "<p>");
  const computed = addressOf(PAGE_CODE, PAGE, "<img src={photo}");
  const inPicture = addressOf(PAGE_CODE, PAGE, "<img src={cup}");
  const file = "src/new.png";

  const refusals: [Partial<Project>, string, Record<string, string>, string][] = [
    [{}, "image.set", { at: text, file, name }, "is not an <img>"],
    [{}, "image.set", { at: computed, file, name }, "code works out the src"],
    [{}, "image.set", { at: inPicture, file, name }, "<picture>"],
    [{}, "image.set", { at: text, file: "src/cup.png", name }, "src/cup.png exists"],
    [{}, "image.set", { at: text, file: "src/new.jpg", name }, "must end in .png"],
    [{}, "image.set", { at: text, file: "../new.png", name }, "is not a path"],
    [{}, "image.set", { at: text, file: "src/none.png" }, "no image of the project"],
    [{}, "image.set", { at: computed, alt: "A cup" }, "code works out the alt"],
    [{ guest: true }, "image.set", { at: text, file: "src/new.svg", name: svg }, "a guest"],
  ];
  for (const [over, command, params, reason] of refusals) {
    const result = await run(recording(over), command, params);
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining(reason) });
  }

  expect(await pageCode()).toBe(PAGE_CODE);
  expect((await readdir(path.join(project.root, "src"))).toSorted()).toEqual([
    "Page.tsx",
    "cup.png",
    "page.module.css",
  ]);
  expect(past.session.steps()).toEqual([]);
});

test("an image that is changed takes its import along, and says what it shows", async () => {
  const code = `import cup from "./cup.png";\nexport const Page = () => <img src={cup} alt="" />;\n`;
  await Bun.write(path.join(project.root, PAGE), code);
  const at = addressOf(code, PAGE, "<img");
  const get = async () => (await run(project, "image.get", { at })).data as ImageData;
  expect(await get()).toEqual({ file: "src/cup.png", alt: "" });

  const file = "src/new.png";
  const name = (await keepImage(project, pngOf(8, 6)))!;
  await run(project, "image.set", { at, file, name, alt: `A "red" {mug}` });
  expect(await pageCode()).toBe(
    `import newImage from "./new.png";\nexport const Page = () => <img src={newImage} alt="A &quot;red&quot; &#123;mug&#125;" />;\n`,
  );
  expect(await get()).toEqual({ file, alt: `A "red" {mug}` });

  await run(project, "image.set", { at, alt: "A cup" });
  expect(await get()).toEqual({ file, alt: "A cup" });
});

test("lists the images and where a new one goes", async () => {
  const { data } = (await run(project, "image.list", {})) as { data: ImagesData };

  expect(data.images.map(({ file }) => file)).toEqual(["src/cup.png"]);
  expect(data.folder).toBe("src");
});
