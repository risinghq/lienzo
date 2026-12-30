import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, mergeConfig, type Plugin } from "vite";
import { playground } from "./playground/vite.ts";
import { excerptOf } from "./src/excerpt.ts";

const HERE = import.meta.dirname;

const PAGES = [
  "index",
  "canvas",
  "agents",
  "start",
  "playground/index",
  "playground/page",
  "playground/stage",
];

// The stylesheet apps/edge links from its own pages, so its name holds no hash.
const APP_PAGES = "app-pages.css";

const INCLUDED = /<!-- include (\w+\.html) -->/g;

const included = (_: string, name: string) =>
  readFileSync(path.join(HERE, "src/shared", name), "utf8").trim();

// The lines of the shop's file from the one that holds the text, drawn as
// `src/listing.ts` draws them, so nothing moves when it takes over.
const LISTING = /<!-- listing (\S+) (\d+) (.+?) -->/g;

const escaped = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function listing(_: string, file: string, count: string, from: string): string {
  const source = readFileSync(path.join(HERE, "../../packages/demo", file), "utf8");
  const rows = excerptOf(source, from, Number(count)).map(
    ({ number, text }) => `<li><span>${number}</span><code>${escaped(text)}</code></li>`,
  );
  if (rows.length === 0) throw new Error(`${file} does not hold ${from}`);

  return `<p class="listing-file">${file}</p>
    <ol class="listing" data-file="${file}" data-lines="${count}" data-from="${escaped(from)}">${rows.join("")}</ol>`;
}

// `/canvas.html` is served as `/canvas`.
const addressOf = (file: string) => file.replace(/(index)?\.html$/, "");

// Puts the parts every page has in their place, and marks the link to the page
// it is on.
const shared = (): Plugin => ({
  name: "shared",
  transformIndexHtml: {
    order: "pre",
    handler: (html, { path: file }) => {
      const link = `<a href="${addressOf(file)}">`;

      return html
        .replace(INCLUDED, included)
        .replace(LISTING, listing)
        .replace(link, link.replace(">", ' aria-current="page">'));
    },
  },
});

export default defineConfig(
  mergeConfig(playground, {
    plugins: [shared()],
    build: {
      target: "esnext",
      rolldownOptions: {
        input: [
          ...PAGES.map((page) => path.join(HERE, `${page}.html`)),
          path.join(HERE, `src/${APP_PAGES}`),
        ],
        output: {
          assetFileNames: ({ names }: { names: string[] }) =>
            names.includes(APP_PAGES) ? "assets/[name][extname]" : "assets/[name]-[hash][extname]",
        },
      },
    },
  }),
);
