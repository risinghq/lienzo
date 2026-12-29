// Turns the project's sources into what a framed page runs, as its dev server
// would. The pages are of the same origin and take it from this window.
import path from "path-browserify";
import { transform } from "sucrase";
import { languageOf } from "../../../../packages/lienzo/src/source/language.ts";
import { OVERRIDES_FILE } from "../../../../packages/lienzo/src/source/overrides.ts";
import { stamp } from "../../../../packages/lienzo/src/source/stamp.ts";
import { has, readText, watch } from "./files.ts";
import { pictureUrls, projectFiles, ROOT } from "./project.ts";
import { stylesheetOf } from "./tailwind.ts";

const SCRIPT = /\.tsx?$/;
const STYLESHEET = "src/style.css";

// `code` holds each module by its file, as CommonJS.
export type Build = {
  code: Map<string, string>;
  pictures: Map<string, string>;
  css: string;
  overrides: string;
};

function compiled(file: string, source: string): string {
  const found = languageOf(file);
  const stamped = found.ok && stamp(found.language, file, source, { usages: "react" });

  return transform(stamped ? stamped.code : source, {
    transforms: ["typescript", "jsx", "imports"],
    jsxRuntime: "automatic",
    production: true,
    filePath: file,
  }).code;
}

async function build(): Promise<Build> {
  const scripts = projectFiles().filter((file) => SCRIPT.test(file));
  const sources = new Map(scripts.map((file) => [file, readText(path.join(ROOT, file))]));
  const overrides = path.join(ROOT, OVERRIDES_FILE);

  return {
    code: new Map([...sources].map(([file, source]) => [file, compiled(file, source)])),
    pictures: pictureUrls,
    css: await stylesheetOf(readText(path.join(ROOT, STYLESHEET)), [...sources.values()]),
    overrides: has(overrides) ? readText(overrides) : "",
  };
}

type Draw = (build: Build) => void;

const pages = new Set<Draw>();
let latest = build();
let isStale = false;

// One edit can write several files, so they are read again together.
function rebuild() {
  if (isStale) return;
  isStale = true;

  queueMicrotask(async () => {
    isStale = false;
    const next = build();

    try {
      const done = await next;
      latest = next;
      for (const draw of pages) draw(done);
    } catch (error) {
      // A source that does not parse leaves the pages as they were.
      console.warn(error);
    }
  });
}

watch((file) => {
  if (file.startsWith(`${ROOT}/`)) rebuild();
});

// Draws a page now and after each edit, until the page goes.
export function follow(draw: Draw, page: Window) {
  pages.add(draw);
  page.addEventListener("pagehide", () => pages.delete(draw));
  void latest.then(draw);
}
